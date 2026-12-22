import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  depth,
  poolWidth,
  poolLength,
  modes,
  modeAt,
  landing,
  bathX,
  bathZ,
  centreZ,
  bedWidth,
} from '../src/basin.ts';
import { tilt } from '../src/sun.ts';
import { waterIndex } from '../src/jet.ts';

test('standing waves meet the stone walls at zero normal slope', () => {
  for (const t of [0, 0.5, 1.9, 3.8, 11])
    for (let i = 0; i < 100; i++) {
      for (const u of [0, poolWidth]) assert.ok(Math.abs(modeAt(u, (poolLength * i) / 100, t, 1).x) < 1e-10);
      for (const v of [0, poolLength]) assert.ok(Math.abs(modeAt((poolWidth * i) / 100, v, t, -1).z) < 1e-10);
    }
  for (const { x, z, omega } of modes) {
    const k = Math.hypot(x, z);
    assert.ok(Math.abs(omega ** 2 - (9.81 * k + 7.2e-5 * k ** 3) * Math.tanh(k * depth)) < 1e-9);
  }
});

test('the perturbed normal is the gradient of the same free surface', () => {
  const delta = 1e-6;
  for (let i = 0; i < 100; i++) {
    const u = i * 0.02,
      v = i * 0.108,
      t = i * 0.041;
    const wave = modeAt(u, v, t, 1);
    const x = (modeAt(u + delta, v, t, 1).y - modeAt(u - delta, v, t, 1).y) / (2 * delta);
    const z = (modeAt(u, v + delta, t, 1).y - modeAt(u, v - delta, t, 1).y) / (2 * delta);
    assert.ok(Math.abs(wave.x + x) < 1e-7);
    assert.ok(Math.abs(wave.z + z) < 1e-7);
  }
});

test('a flat surface obeys Snell and maps a wall hit continuously to the bed', () => {
  const sine = tilt / Math.hypot(1, tilt) / waterIndex;
  const dir = new T.Vector3(-sine, -Math.sqrt(1 - sine ** 2), 0);
  const reach = (depth * dir.x) / dir.y,
    low = bathX - poolWidth / 2;
  for (const e of [-0.0000001, 0, 0.0000001]) {
    assert.ok(Math.abs(landing(low + reach + e, 0, 1, 0, dir).x - low) < 0.000001);
  }
  assert.ok(Math.abs(landing(low + 0.5 * reach, 0, 1, 0, dir).x - low + depth * 0.5) < 1e-6);
  assert.ok(Math.abs(landing(low + 1, 0, 1, 0, dir).x - low - 1 + reach) < 1e-6);
});

test('both refracted footprints stay within their respective atlas halves and produce folds', () => {
  const incoming = new T.Vector3(-tilt, -1, 0).normalize();
  let folded = 0,
    wall = 0;
  for (const side of [-1, 1]) {
    const low = side * bathX - poolWidth / 2;
    function trace(x, z, t) {
      const wave = modeAt(x - low, z - bathZ + poolLength / 2, t, side);
      const n = new T.Vector3(wave.x, 1, wave.z).normalize();
      const eta = 1 / waterIndex,
        cos = n.dot(incoming);
      const direction = incoming
        .clone()
        .multiplyScalar(eta)
        .addScaledVector(n, -eta * cos - Math.sqrt(1 - eta * eta * (1 - cos * cos)));
      assert.ok(direction.x < 0);
      const point = landing(x, z, side, wave.y, direction);
      assert.ok(point.x >= low - depth - 0.03 && point.x <= low + poolWidth);
      assert.ok(Math.abs(point.y - centreZ) < bedWidth);
      if (point.x < low) wall++;
      return point;
    }
    for (let i = 0; i < 16000; i++) {
      const x = low + (side < 0 ? 0.85 : 0.06) + 0.005 * (i % 95);
      const z = centreZ + 1.93 * Math.sin(i * 0.1555);
      const t = i * 0.0036;
      const p = trace(x, z, t);
      const tangent = trace(x + 0.001, z, t).sub(p);
      if (tangent.cross(trace(x, z + 0.001, t).sub(p)) < 0) folded++;
    }
  }
  assert.ok(wall > 100);
  assert.ok(folded > 20, 'the ray map should turn over at the caustic');
});
