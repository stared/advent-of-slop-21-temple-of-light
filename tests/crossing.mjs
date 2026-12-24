import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  axisZ,
  facePoint,
  fold,
  fromRoof,
  bend,
  toRain,
  foldNormal,
  rayAtX,
  reveal,
} from '../src/crossing.ts';
import { tilt } from '../src/sun.ts';
import { centreZ } from '../src/wake.ts';
import { sunlight } from '../src/eclipse.ts';
import { roof, incidence } from '../src/grating.ts';
import { angleMirrors, cloister } from '../src/return.ts';
import { vaults } from '../src/vault.ts';
import { blockedNorth, northGate, seesVaults, supplyRain } from '../src/route.ts';
import { sheet } from '../src/scan.ts';
import {
  bins,
  angularLimit,
  dropDensity,
  innerAngle,
  indexOfWater,
  outerAngle,
  deflection,
} from '../src/bow.ts';

const V = T.Vector3;
const mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
const east = cloister(mat),
  north = vaults(mat);
const trace = (points, p, d, near, far) => new T.Raycaster(p, d, near, far).intersectObjects(points)[0];

test('the tilted mirror sends real rays from the roof through the reveal and above the visitor', () => {
  const geometry = [east.structure, north.rain];
  for (const s of sunlight)
    for (const dx of [-0.429, 0.429])
      for (const dz of [-0.99, 0.99]) {
        const dir = new V(-s.x, -1, -s.y).normalize();
        let mirrorP = facePoint(dx, dz);
        for (let i = 0; i < 5; i++) mirrorP = facePoint(dx + (s.x - 0.62) * (mirrorP.y - roof.y), dz);
        const origin = mirrorP.clone().addScaledVector(dir, (roof.y - mirrorP.y) / dir.y);
        assert.ok(Math.abs(origin.x - roof.x) < roof.width / 2);
        assert.ok(Math.abs(origin.z - roof.z) < roof.length / 2);
        const first = trace(geometry, origin, dir, 0.0001, 40);
        assert.ok(
          first && first.point.distanceTo(mirrorP) < 0.0001,
          'ray failed at mirror ' + first?.point.toArray(),
        );
        const reflected = dir.clone().reflect(first.face.normal);
        assert.ok(reflected.dot(toRain) > 0.99998);
        const distance = (sheet.z - mirrorP.z) / reflected.z;
        const crossing = rayAtX(mirrorP, reflected, 12.5);
        assert.ok(crossing.y > 2.25 && crossing.y < 5);
        assert.ok(Math.abs(crossing.z - axisZ(12.5)) < 1.46);
        const blocked = trace(geometry, mirrorP, reflected, 0.0001, distance);
        assert.ok(!blocked, 'obstruction at ' + blocked?.point.toArray());
        assert.ok(trace([east.shutter], mirrorP, reflected, 0.0001, distance));
      }
});

test('the shutter stays closed off the tread and both directions clear after it rises', () => {
  const gate = reveal();
  assert.equal(gate(10, 12.5, -47).lift, 0);
  assert.ok(blockedNorth(fold.shutterX, axisZ(fold.shutterX), 2.24, 2.24));
  assert.equal(gate(0.8, 19, -48).start, true);
  const state = gate(5, 19, -48);
  assert.ok(state.settle && state.lift > 5 && state.laser === 0);
  for (let i = 0; i <= 200; i++) {
    const x = 18 - (10 * i) / 200;
    assert.ok(!blockedNorth(x, axisZ(x), 2.24, 2.24, state.lift));
  }
  for (let x = 0; x < 11; x += 0.05) assert.ok(!blockedNorth(x, -43.05, 2.24, 2.24, state.lift));
  for (let x = 12.4; x <= 16.1; x += 0.1)
    for (const side of [-1, 1]) {
      assert.ok(blockedNorth(x, axisZ(x) + side * 1.6, 2.24, 2.24, state.lift));
    }
});

test('the caustic of a drop is stationary at the spectral rim', () => {
  const red = outerAngle(650),
    blue = outerAngle(450);
  assert.ok(red > blue && (red * 180) / Math.PI > 42.2 && (red * 180) / Math.PI < 42.4);
  assert.ok((blue * 180) / Math.PI > 41 && (blue * 180) / Math.PI < 41.2);
  for (const nm of [410, 450, 535, 620, 690]) {
    const n = indexOfWater(nm);
    const b = Math.sqrt((4 - n * n) / 3);
    const peak = deflection(n, b);
    for (const delta of [-0.01, 0.01]) assert.ok(deflection(n, b + delta).angle < peak.angle);
    assert.ok(peak.power > 0 && peak.power < 1);
  }
  const lookup = dropDensity();
  const channel = (a, i) => lookup[4 * Math.floor((a / angularLimit) * bins) + i];
  assert.ok(channel(red, 0) > channel(red, 2));
  assert.ok(channel(blue, 2) > channel(blue, 0));
});

test('a second reflection reverses the order of the colours and bounds a dark band', () => {
  const red = innerAngle(650),
    blue = innerAngle(450);
  assert.ok(red < blue);
  assert.ok(Math.abs((red * 180) / Math.PI - 50.54) < 0.03);
  assert.ok(Math.abs((blue * 180) / Math.PI - 52.61) < 0.03);
  for (const nm of [410, 450, 535, 620, 690]) {
    const n = indexOfWater(nm);
    const b = Math.sqrt((9 - n * n) / 8);
    const stationary = deflection(n, b, 2);
    for (const delta of [-0.01, 0.01]) assert.ok(deflection(n, b + delta, 2).angle > stationary.angle);
    const first = deflection(n, b, 1);
    assert.ok(stationary.power > 0 && stationary.power < first.power);
  }
  const lookup = dropDensity();
  const channel = (a, i) => lookup[4 * Math.floor((a / angularLimit) * bins) + i];
  const secondaryRed = channel(red + 0.007, 0);
  assert.ok(secondaryRed > channel(red + 0.007, 2));
  assert.ok(secondaryRed < channel(outerAngle(650) - 0.007, 0));
  assert.ok(channel(blue + 0.007, 2) > channel(blue + 0.007, 0));
  for (let angle = 44; angle < 49; angle += 0.1)
    for (let i = 0; i < 3; i++) assert.equal(channel((angle * Math.PI) / 180, i), 0);
});

test('both bright arcs fit on the wet sheet from the dry bank', () => {
  const eye = new V(0, 1.62, -43.1);
  const direction = fromRoof.clone().reflect(foldNormal);
  let nearest = Infinity,
    farthest = -Infinity;
  for (let i = 0; i < 36; i++)
    for (let j = 0; j < 24; j++) {
      const ray = facePoint(0.84 * (i / 35 - 0.5), 1.95 * (j / 23 - 0.5));
      const at = ray.clone().addScaledVector(direction, (sheet.z - ray.z) / direction.z);
      if (Math.abs(at.x) > 5.35) continue;
      const angle = at.sub(eye).angleTo(direction);
      nearest = Math.min(nearest, angle);
      farthest = Math.max(farthest, angle);
    }
  assert.ok(nearest < outerAngle(410) && farthest > outerAngle(680));
  assert.ok(farthest > innerAngle(410));
  assert.ok(bend.y > eye.y);
});

import { returnJourney } from '../src/route.ts';
test('the approach to the projection works on both routes home', () => {
  for (const entry of [
    [13, -11],
    [0, -17.5],
  ]) {
    const returning = returnJourney();
    assert.equal(returning(0, 0), false);
    assert.equal(returning(9, -45), false);
    assert.equal(returning(32, -68), false);
    assert.equal(returning(12, -47), false);
    assert.equal(returning(0, -29), false);
    assert.equal(returning(...entry), true);
  }
});

test('the blue end of the grating is visible after one or two reflections', () => {
  const [plate, , bend] = angleMirrors;
  const surfaces = [east.structure, east.floor, north.bend, north.floor];
  for (const eye of [
    new V(15.8, 1.62, -78),
    new V(23, 1.62, -78),
    new V(0, 1.62, -69),
    new V(0, 1.62, -63),
  ]) {
    const double = eye.x === 0;
    const virtual = eye.clone();
    if (double) virtual.addScaledVector(bend.normal, -2 * eye.clone().sub(bend.centre).dot(bend.normal));
    const point = new V(double ? -1.79 : -0.44, 0, 0)
      .applyAxisAngle(new V(0, 1, 0), plate.heading)
      .add(plate.centre);
    // Aim beyond the lip of the reflecting pond on the longer path.
    const distance = double ? 39.5 : 36;
    point.y = (1.62 * distance) / (virtual.distanceTo(point) + distance);
    const direction = point.clone().sub(virtual).normalize();
    let start = eye;
    if (double) {
      direction.reflect(bend.normal);
      const first = trace(surfaces, start, direction, 0.001, 26);
      assert.ok(first && Math.abs(first.point.clone().sub(bend.centre).dot(bend.normal)) < 0.001);
      direction.reflect(first.face.normal);
      start = first.point;
    }
    const hit = trace(surfaces, start, direction, 0.002, 40);
    assert.ok(hit && hit.point.distanceTo(point) < 0.002);
    const seen = trace(surfaces, point, direction.reflect(hit.face.normal), 0.002, 58);
    assert.ok(seen && seen.object === east.galleryFloor && Math.abs(seen.point.z - roof.z) < roof.length / 2);
    const dx = seen.point.x - roof.x;
    const wavelength = roof.period * (incidence + dx / Math.hypot(dx, roof.y));
    assert.ok(wavelength > 390 && wavelength < 490, wavelength.toString());
  }
});

test('the return mirror shows the original sunbeam through the gate throughout the approach', () => {
  const { centre, normal } = angleMirrors[1];
  // Reflect the target into virtual space, then test the first
  // intersection and reflected leg against the constructed passage.
  for (const [x, z] of [
    [32, 4],
    [29, 0],
    [26, -4],
    [25, -6],
    [24, -6],
    [24, -7],
    [24, -8],
    [24, -9],
    [24, -10],
  ]) {
    const eye = new V(x, 1.62, z);
    const target = new V(tilt * eye.y, eye.y, centreZ);
    const virtual = target.clone().addScaledVector(normal, -2 * target.clone().sub(centre).dot(normal));
    const incoming = virtual.sub(eye).normalize();
    const hit = trace([east.structure], eye, incoming, 0.001, 26);
    assert.ok(hit && Math.abs(hit.face.normal.dot(normal)) > 0.99999);
    const reflected = incoming.reflect(hit.face.normal);
    const gate = rayAtX(hit.point, reflected, 15.29);
    assert.ok(Math.abs(gate.z + 11) < 1.86);
    assert.ok(!trace([east.structure], hit.point, reflected, 0.002, target.distanceTo(hit.point)));
    assert.ok(rayAtX(hit.point, reflected, target.x).distanceTo(target) < 0.001);
  }
  for (const { centre } of angleMirrors) assert.ok(blockedNorth(centre.x, centre.z, 2.24, 2.24));
});

test('the return to the original tread restores the projector and leaves a way back', () => {
  const move = reveal();
  const wet = () => move(6, 11.44, axisZ(fold.west));
  const first = wet();
  assert.ok(first.start && first.lift > 5 && first.laser === 0);
  assert.equal(move(6, 19, -48).laser, 0);
  assert.ok(wet().lift > 5);
  for (let i = 0; i < 80; i++) {
    const state = move(0.1, 0, -25, true);
    if (state.lift > 2.42) assert.equal(state.laser, 0);
    if (i === 79) assert.ok(state.lift === 0 && state.laser === 1);
  }
  assert.ok(wet().lift > 5);
  assert.ok(move(10, 14.45, axisZ(14.45), true).lift > 5);
});

test('the side shutter and the far aisle work on a first visit with the original door closed', () => {
  const door = northGate(),
    cross = reveal();
  assert.ok(!seesVaults(4, true, false, 0, true));
  assert.ok(!seesVaults(-10, false, false, 0, true));
  const open = cross(6, 18, axisZ(18));
  assert.ok(open.lift > 4);
  assert.ok(supplyRain(18, axisZ(18), 0, open.open));
  for (const [x, z] of [
    [18, axisZ(18)],
    [14, axisZ(14)],
    [9, -45],
    [0, -45],
    [0, -27],
  ]) {
    assert.ok(seesVaults(z, x > 14.53, open.lift > 0, 0, false));
    assert.equal(door(1, x, z).gap, 0);
  }
  assert.ok(seesVaults(-77, true, false, 0, false));
  assert.ok(seesVaults(-56, false, false, 0, false));
  for (const x of [8.8, -8.8]) assert.ok(supplyRain(x, -48.35, 0, false));
  assert.ok(!supplyRain(0, -62, 0, false));
  assert.ok(!supplyRain(20, -25, 0, false));
  assert.ok(door(0.1, 0, -24.9).release);
  assert.ok(!blockedNorth(0, -19.33, door(4, 0, -21).gap));
});
