import { delivered, pickup, halfWalk, track, lengths } from '../src/relay.ts';
import { arches, transmitted, schedule } from '../src/jet.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { vaults } from '../src/vault.ts';
import { build } from '../src/hall.ts';
import { homePlate } from '../src/route.ts';
import { centreZ } from '../src/wake.ts';
import { angleMirrors, cloister } from '../src/return.ts';
import { reflector } from '../src/reflector.ts';
import {
  reflectAt,
  emitter,
  receiver,
  drum,
  globeRadius,
  lampRadius,
  apertureCount,
} from '../src/ellipse.ts';
import { roof, exitSine, eastWall } from '../src/grating.ts';
import { directions } from '../src/sun.ts';
import { lens, orbit, pointOnRay, absorber } from '../src/scan.ts';
import { imageRadius } from '../src/pairs.ts';
import { structure } from '../src/court.ts';
import { ground, court, well as cassette } from '../src/courtPlan.ts';

// Run against the same triangles that are sent to WebGL. This catches
// edge trim, wall faces and housings intruding into an otherwise valid path.
const mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
const gallery = vaults(mat);
const east = cloister(mat);
const jetState = { value: arches.map(() => new T.Vector4()) };
const west = reflector({}, new T.Group(), jetState);
west.group.updateMatrixWorld(true);
const V = T.Vector3;
function first(mesh, start, dir, near = 0.0001, far = 100) {
  const ray = new T.Raycaster(start, dir.clone().normalize(), near, far);
  return ray.intersectObject(mesh)[0];
}

test('the sweep clears the header and reaches the absorber', () => {
  for (let t = 0; t < 65; t += 2.25) {
    const curve = orbit(t);
    for (let j = 0; j < 20; j++) {
      const uv = curve(j / 20, new T.Vector2());
      const screen = pointOnRay(uv, absorber);
      const hit = first(gallery.rain, lens, screen.clone().sub(lens));
      assert.ok(hit && hit.point.distanceTo(screen) < 0.003, `blocked at ${t}s, sample ${j}`);
    }
  }
});

const chamber = structure(mat);
test('door reveals have one exposed face across room boundaries', () => {
  const entry = build(mat);
  entry.hall.updateMatrixWorld(true);
  const surfaces = [chamber, east.structure, entry.wall, entry.architecture, gallery.rain];
  function check(origin, direction) {
    const hits = new T.Raycaster(origin, direction, 0, 3).intersectObjects(surfaces);
    const front = hits.filter((h) => h.face.normal.dot(direction) < 0);
    assert.ok(front.length, `gap at ${origin.toArray()}`);
    const adjacent = front.filter((h) => h.distance - front[0].distance < 0.0001);
    assert.equal(adjacent.length, 1, `coincident faces at ${front[0].point.toArray()}`);
  }
  const up = new V(0, 1, 0);
  for (const x of [24, 32]) for (const z of [-8.05, -8.19, -8.45]) check(new V(x + 0.34, 1.637, z), up);
  for (const z of [-25.94, -19.3, -19.1, 19.12, 19.93]) check(new V(0.38, 1.637, z), up);
  for (const x of [15.07, 15.3]) check(new V(x, 1.637, -11), up);
  for (const s of [-1, 1]) {
    const across = new V(s, 0, 0);
    for (const x of [24, 32])
      for (const z of [-8.01, -8.13, -8.27, -8.32, -8.61, -8.76]) check(new V(x, 1.637, z), across);
    for (const z of [-19.13, -19.24, -25.91]) check(new V(0, 1.637, z), across);
    for (const x of [15.01, 15.14, 15.24]) check(new V(x, 1.637, -11), new V(0, 0, s));
  }
});

test('the entire overhead plate clears the flared rim from both entrances and the far bank', () => {
  const { x, z, height } = court;
  for (const eye of [
    new V(32, 1.62, -7.2),
    new V(22.2, 1.62, -7.5),
    new V(41, 1.62, 10),
    new V(32, 1.62, 4),
  ]) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      const end = new V(x + imageRadius * Math.cos(a), height, z + imageRadius * Math.sin(a));
      const hit = first(chamber, eye, end.clone().sub(eye));
      assert.ok(hit && hit.point.distanceTo(end) < 0.002, JSON.stringify([eye, end, hit?.point]));
    }
  }
});
test('both sites of any central exposure fit the upward view at the pitch limit', () => {
  const halfAngle = Math.atan(imageRadius / (court.height - 1.62));
  assert.ok(halfAngle + Math.PI / 2 - 1.52 < (33 * Math.PI) / 180);
});

test('the walking surface follows the actual stone and cover across the court', () => {
  for (let i = 0; i < 130; i++) {
    const a = 2.4 * i,
      r = (11.5 * i) / 130;
    const x = 32 + r * Math.cos(a),
      z = 4 + r * Math.sin(a);
    const hit = first(chamber, new V(x, 3, z), new V(0, -1, 0));
    assert.ok(hit && Math.abs(hit.point.y - ground(x, z)) < 0.018);
  }
});

test('the entire solar disc clears the reveals on the sky side of the slit', () => {
  for (const s of [-1, 1])
    for (const r of [-1, 1]) {
      const corner = new V(
        roof.x + s * (roof.width / 2 - 0.0001),
        roof.y,
        roof.z + r * (roof.length / 2 - 0.0001),
      );
      for (const d of directions) {
        assert.equal(first(east.structure, corner, new V(d.x, 1, d.y)), undefined);
      }
    }
});

test('the trim clears both orders, including the red rays at grazing incidence', () => {
  for (const dx of [-0.429, 0, 0.429])
    for (const dz of [-6.99, 0, 6.99])
      for (const nm of [0, 380, 450, 530, 600, 650, 740]) {
        const pos = new V(roof.x + dx, roof.y, roof.z + dz);
        const u = exitSine(nm);
        const direction = new V(u, -Math.sqrt(1 - u * u), 0);
        const hit = first(east.structure, pos, direction);
        const floor = first(east.floor, pos, direction);
        const closest = (floor?.distance ?? Infinity) < (hit?.distance ?? Infinity) ? floor : hit;
        assert.ok(
          closest && (Math.abs(closest.point.y) < 0.003 || Math.abs(closest.point.x - eastWall) < 0.003),
          `roof occluded at ${dx}, ${dz}, ${nm} nm`,
        );
      }
});

test('the interpolated silver surface and the globe clear the mounting hardware', () => {
  for (let t = 0; t < 19; t += 1.75)
    for (let i = 0; i < apertureCount; i++) {
      const { angle, phi } = drum(t, i);
      const { at, incoming, outgoing } = reflectAt(angle, phi);
      const hit = first(west.group, emitter, incoming, lampRadius + 0.005);
      assert.ok(hit && hit.point.distanceTo(at) < 0.004);
      const ret = first(west.group, at, outgoing, 0.006);
      assert.ok(ret && Math.abs(ret.point.distanceTo(receiver) - globeRadius) < 0.003);
    }
});

test('the violet beam is confined below the walk between the source and crystal', () => {
  const eye = new V(court.x, 1.62, court.z - 0.38);
  const glazing = first(chamber, eye, new V(0, -1, 0));
  closeTo(glazing.point.y, 0);
  const middle = new V(court.x, cassette.axis, court.z - 0.38);
  const down = first(chamber, middle, new V(0, -1, 0));
  closeTo(down.point.y, -cassette.depth);
  for (const [sign, stop] of [
    [-1, -0.818],
    [1, 0.054],
  ]) {
    const block = first(chamber, middle, new V(0, 0, sign));
    closeTo(block.point.z, court.z + stop);
  }
  function closeTo(a, b) {
    assert.ok(Math.abs(a - b) < 0.001, a + ' vs ' + b);
  }
});

test('each water interruption removes its own outgoing ray, reflection and share at the second focus', () => {
  assert.equal(arches.length, apertureCount);
  west.advance(24, -15.2, -57);
  const u = west.material.uniforms;
  function paint(time) {
    jetState.value.forEach((v, i) => (v.w = transmitted(time, i)));
    west.prepare();
    return u.spots.value.map((p) => p.w);
  }
  const whole = paint(15);
  const peak = u.received.value;
  for (const [i, t] of schedule.entries()) {
    const power = delivered(i, 1, 1);
    assert.ok(power < pickup && power > 0);
    assert.equal(power, whole[i]);
    const cut = paint(t.cut + 0.1);
    assert.equal(cut[i], 0);
    for (let k = 0; k < cut.length; k++) if (k !== i) assert.equal(cut[k], whole[k]);
    assert.ok(u.received.value < peak && u.received.value > 0);
    assert.equal(paint(t.cut + t.duration)[i], 0);
    assert.equal(paint(t.cut + t.duration + 1)[i], whole[i]);
  }
});

test('the relay cannot transmit with the input diverted or its aperture closed', () => {
  for (let i = 0; i < apertureCount; i++) {
    assert.equal(delivered(i, 1, 0), 0);
    assert.equal(delivered(i, 0, 1), 0);
    assert.ok(delivered(i, 0.68, 0.57) < 0.68 * pickup * 0.57);
  }
});

test('the buried runs start at the receiving bells, meet tangentially and never cross', () => {
  const delta = 0.0001;
  for (const [i, arch] of arches.entries()) {
    assert.ok(Math.abs(track(i, 3.45) - arch.z) < 1e-10);
    assert.ok(lengths[i] > 34 && lengths[i] < 40);
    for (const x of [-halfWalk, halfWalk]) {
      assert.ok(Math.abs(track(i, x + delta) - track(i, x - delta)) < 1e-8);
    }
    if (i > 0)
      for (let x = -3.45; x <= 3.45; x += 0.01) {
        const offset = track(i - 1, x) - track(i, x);
        const slope = (track(i, x + delta) - track(i, x - delta)) / (2 * delta);
        assert.ok(offset / Math.hypot(1, slope) > 0.072);
      }
  }
});

test('a moving obstruction can interrupt an outer beam on either side of the curved mirror', () => {
  const block = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat);
  const object = new T.Group();
  object.add(block);
  const feeds = { value: arches.map(() => new T.Vector4(0, 0, 0, 1)) };
  const room = reflector({}, object, feeds);
  const i = 4;
  room.advance(30, -15.2, -57);
  const { angle, phi } = drum(30, i);
  const { at, distance } = reflectAt(angle, phi);
  const u = room.material.uniforms;
  for (const [end, sign] of [
    [emitter, -1],
    [receiver, 1],
  ]) {
    object.position.copy(at).lerp(end, 0.1);
    object.position.x -= 0.25;
    assert.ok(Math.abs(object.position.x - emitter.x) > 1.1);
    room.prepare();
    const cut = u.interruption.value[i];
    assert.ok(cut.y < 0.02);
    assert.ok((cut.x - distance) * sign > 0);
    object.position.x -= 2;
    room.prepare();
    assert.equal(cut.y, 1);
  }
});

test('the return mirror connects the two light axes through the actual open doorways', () => {
  const entry = build(mat);
  const plate = angleMirrors[1];
  const a = new V(0, 1.62, centreZ),
    b = new V(court.x, 1.62, court.z);
  entry.hall.updateMatrixWorld(true);
  assert.ok(first(entry.hall, a, plate.centre.clone().sub(a))?.distance < 16);
  entry.eastDoors.forEach((leaf, i) => (leaf.position.z += (i === 0 ? -1 : 1) * 2.24));
  entry.hall.updateMatrixWorld(true);
  for (const height of [0.74, 1.62, 2.7]) {
    const target = new V(homePlate.axisX, height, homePlate.axisZ);
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const start = from.clone().setY(height),
        end = to.clone().setY(height);
      const dir = target.clone().sub(start).normalize();
      const hit = first(east.structure, start, dir);
      assert.ok(hit && hit.point.distanceTo(target) < 0.00001);
      const reflected = dir.clone().reflect(plate.normal);
      assert.ok(
        hit.point.clone().addScaledVector(reflected, hit.point.distanceTo(end)).distanceTo(end) < 0.00001,
      );
      for (const object of [entry.hall, chamber]) {
        assert.ok(!first(object, start, dir, 0.001, start.distanceTo(target)));
        assert.ok(!first(object, hit.point, reflected, 0.001, hit.point.distanceTo(end)));
      }
    }
  }
});
