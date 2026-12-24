import { closedEdge } from '../src/oculus.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { build } from '../src/hall.ts';
import { directions, tilt } from '../src/sun.ts';
import {
  direction,
  solarSurface,
  solarCells,
  sunlight,
  tangent,
  pilot,
  plateAt,
  stopFraction,
  homecoming,
  pupil,
  obliquity,
  optics,
  magnification,
  heliographRay,
  inclination,
  imageDistance,
  pivot,
} from '../src/eclipse.ts';

const V = T.Vector3;
const screenNormal = new V(tilt, -1, 0).normalize();
const screenUp = new V(1, tilt, 0).normalize();
const entranceAxis = new V(tilt, 1, 0).normalize();
const across = new V(1, -tilt, 0).normalize();
const room = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
room.setSlide(-closedEdge);
function close(a, b, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
}

test('the sky, the angular shadow samples and the enlarged image agree on the side of the eclipse', () => {
  assert.equal(sunlight.length, directions.length);
  for (const s of sunlight) {
    const ray = new V(s.x, 1, s.y);
    const u = ray.dot(across) / ray.dot(entranceAxis) / tangent,
      v = ray.z / ray.dot(entranceAxis) / tangent;
    assert.ok(solarSurface(u, v));
    const { position } = heliographRay(u, v);
    const offset = position.sub(pivot);
    close(offset.dot(screenNormal), optics.skin);
    close(-offset.dot(screenUp) / (imageDistance * magnification * tangent), u);
    close(-offset.z / (imageDistance * magnification * tangent), v);
    close(direction(u, v).distanceTo(s), 0);
  }
  assert.equal(solarSurface(0, 0), false);
  assert.equal(solarSurface(0.87, 0), true);
});

test('both edges of the exit pupil pass the entire solar limb inside the floor mirror', () => {
  const radius = (optics.objective * 0.5) / magnification;
  let largest = 0;
  for (let i = 0; i < 256; i++) {
    const a = (2 * Math.PI * i) / 256;
    for (let j = 0; j < 32; j++) {
      const b = (2 * Math.PI * j) / 32;
      const { hit, position } = heliographRay(
        Math.cos(a),
        Math.sin(a),
        radius * Math.cos(b),
        radius * Math.sin(b),
      );
      const r = Math.hypot(hit.x, hit.z - optics.z);
      largest = Math.max(largest, r);
      assert.ok(r < 1.2);
      assert.ok(position.distanceTo(pivot) < 1.7);
    }
  }
  assert.ok(largest > 1.17);
});

test('the pivoted screen actually intercepts the bundle and trim clears both segments', () => {
  room.setStop(1, 1);
  room.screen.rotation.z = inclination;
  room.hall.updateMatrixWorld(true);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const { hit, position } = heliographRay(Math.cos(a), Math.sin(a));
    const outward = pupil.clone().sub(hit).normalize();
    const top = new T.Raycaster(hit, outward).intersectObject(room.architecture)[0];
    assert.equal(top.object, room.plate);
    close(top.point.y, optics.height + 0.0002, 0.0001);
    assert.ok(Math.hypot(top.point.x - optics.height * tilt, top.point.z - optics.z) < 0.03);
    const reflected = position.clone().sub(hit).normalize();
    const face = new T.Raycaster(hit, reflected).intersectObject(room.architecture)[0];
    assert.ok(face.object === room.screen, 'blocked at ' + i + ' ' + face.point.toArray());
    close(face.point.distanceTo(position), 0, 0.0001);
  }
});

test('the overhead bores all have an unobstructed path to the entrance tread', () => {
  room.hall.updateMatrixWorld(true);
  for (let i = -2; i <= 2; i++) {
    const x = -0.84 + pilot.middle + i * pilot.pitch + tilt * 3.6;
    assert.ok(x + pilot.radius < 2.5);
    for (const s of directions) {
      const high = x + s.x * 0.4;
      assert.ok(high + pilot.radius < 2.8);
      const ray = new T.Raycaster(new V(x, 3.5999, 21.32), new V(-s.x, -1, -s.y).normalize());
      const stop = ray.intersectObject(room.hall)[0];
      close(stop.point.y, 0.012, 0.00002);
    }
  }
});

test('the array is a set of separated images outside the mirror and inside the open diaphragm', () => {
  const semimajor = optics.height * obliquity ** 2 * tangent + optics.perforation;
  for (let j = 0; j < 5; j++) {
    const r = 1.44 + optics.spacing * j;
    assert.ok(r + optics.perforation < 2.72);
    assert.ok(r - semimajor > 1.235);
    assert.ok(r * Math.sin(Math.PI / (30 + 6 * j)) > semimajor);
  }
  assert.ok(optics.spacing > 2 * semimajor);
});

test('the return diaphragm admits the area inside every blade and the circular bore', () => {
  const step = (2 * Math.PI) / optics.blades;
  for (const a of [0, 0.001, 0.1, 0.286, 0.7, 1.2, 2.1, 2.68, 2.73, 2.77]) {
    for (const radius of [1.2, optics.radius]) {
      let sum = 0;
      const count = 16384;
      for (let j = 0; j < count; j++) {
        const theta = step * ((j + 0.5) / count - 0.5);
        const reach = Math.min(radius, a / Math.cos(theta));
        sum += reach * reach;
      }
      close(stopFraction(radius, a), sum / (count * radius ** 2), 1e-8);
    }
  }
});

test('a narrow beam stays on the moving panel which locks before the telescope opens', () => {
  for (let i = 0; i <= 2000; i++) {
    const { close, turn, lens, holes } = plateAt(i / 100);
    if (turn > 0 && turn < 1) assert.ok(close > 0.87 && close < 0.91);
    if (holes > 0) assert.equal(close, 1);
    if (lens > 0) assert.equal(turn, 1);
  }
  const trip = homecoming();
  assert.equal(trip(70, false, true).close, 0);
  assert.equal(trip(70, true, false).close, 0);
  assert.equal(trip(0.5, true, true).close, 0);
  const cues = [];
  for (let i = 0; i <= 1200; i++) {
    const state = trip(1 / 60, false, true);
    for (const k of ['shutter', 'movement', 'lock', 'uncap']) if (state[k]) cues.push(k);
  }
  assert.deepEqual(cues, ['shutter', 'movement', 'lock', 'uncap']);
});

import { skyIntegral, resolution } from '../src/eclipse.ts';
import { solarSpectrum, spectralIntegral } from '../src/grating.ts';
test('the tabulated sky conserves crescent power and resolves the lunar shadow', () => {
  const { bytes, flux } = skyIntegral();
  close(flux, 0.2696, 0.00025);
  const cdf = (x, y) => {
    const a = 2 * (x + (resolution + 1) * y);
    return (bytes[a] * 256 + bytes[a + 1]) / 65535;
  };
  const n = resolution;
  close(cdf(0, 0), 0);
  close(cdf(n, n), 1);
  assert.ok(cdf(n / 2, n) < 0.13);
  assert.ok(cdf(n, n / 2) > 0.65);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      assert.ok(cdf(i + 1, j) >= cdf(i, j));
      assert.ok(cdf(i, j + 1) >= cdf(i, j));
    }
});
test('broadening the spectrum with the crescent retains the integrated white point', () => {
  const source = spectralIntegral();
  const blurred = solarSpectrum();
  for (let i = 0; i < 3; i++) close(blurred.at(i - 4), 1, 0.00001);
  assert.ok(blurred.some((v, i) => Math.abs(v - source[i]) > 0.001));
});

test('finite sky patches follow the limb-darkened crescent across a travelling edge in sixteen orientations', () => {
  const samples = [];
  for (let i = 0; i < 256; i++)
    for (let j = 0; j < 256; j++) {
      const u = (i - 127.5) / 128,
        v = (j - 127.5) / 128;
      if (!solarSurface(u, v)) continue;
      const s = direction(u, v);
      samples.push([s.x - tilt, s.y, 0.4 + 0.6 * Math.sqrt(1 - u * u - v * v)]);
    }
  let max = 0,
    steps = 0,
    soft = 0,
    hard = 0;
  for (let k = 0; k < 16; k++) {
    const nx = Math.cos((k * Math.PI) / 16),
      ny = Math.sin((k * Math.PI) / 16);
    const bin = new Float64Array(200);
    const half = 0.007,
      delta = (2 * half) / bin.length;
    for (const [x, y, w] of samples) bin[Math.floor((nx * x + ny * y + half) / delta)] += w;
    const full = bin.reduce((a, b) => a + b);
    let sum = 0;
    for (let j = 0; j < bin.length; j++) {
      const edge = (j + 1) * delta - half;
      let visible = 0,
        point = 0;
      for (const { ray, covariance: c } of solarCells) {
        const r = Math.sqrt(5 * (nx * nx * c.x + 2 * nx * ny * c.y + ny * ny * c.z));
        const gap = edge - (nx * (ray.x - tilt) + ny * ray.y);
        const t = Math.max(0, Math.min(1, 0.5 + (0.5 * gap) / r));
        visible += (t * t * (3 - 2 * t)) / solarCells.length;
        if (gap > 0) point += 1 / solarCells.length;
      }
      sum += bin[j];
      max = Math.max(max, Math.abs(visible - sum / full));
      soft += (visible - sum / full) ** 2;
      hard += (point - sum / full) ** 2;
      steps++;
    }
  }
  assert.ok(max < 0.011);
  assert.ok(Math.sqrt(soft / steps) < 0.0015);
  assert.ok(soft < hard / 80);
});
