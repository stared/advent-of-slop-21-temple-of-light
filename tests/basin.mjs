import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  depth,
  poolWidth,
  poolLength,
  modes,
  wavemaker,
  paddle,
  bathX,
  bathZ,
  centreZ,
} from '../src/wake.ts';
import { landing } from '../src/basin.ts';
import { tilt } from '../src/sun.ts';
import { waterIndex } from '../src/jet.ts';

test('standing waves meet the stone walls at zero normal slope', () => {
  const w = wavemaker();
  for (const t of [0, 0.5, 1.9, 3.8, 11]) {
    w.step(t, t < 1);
    for (let i = 0; i < 10; i++) {
      for (const u of [0, poolWidth]) assert.ok(Math.abs(w.sample(u, (poolLength * i) / 10).x) < 1e-10);
      for (const v of [0, poolLength]) assert.ok(Math.abs(w.sample((poolWidth * i) / 10, v).z) < 1e-10);
    }
  }
  for (const { x, z, omega } of modes) {
    const k = Math.hypot(x, z);
    assert.ok(Math.abs(omega ** 2 - (9.81 * k + 7.2e-5 * k ** 3) * Math.tanh(k * depth)) < 1e-9);
  }
});

test('the perturbed normal is the gradient of the same free surface', () => {
  const delta = 1e-6;
  const w = wavemaker();
  w.step(0.5, true);
  for (let i = 0; i < 100; i++) {
    const u = i * 0.02,
      v = i * 0.108;
    w.step(0.04, false);
    const wave = w.sample(u, v);
    const x = (w.sample(u + delta, v).y - w.sample(u - delta, v).y) / (2 * delta);
    const z = (w.sample(u, v + delta).y - w.sample(u, v - delta).y) / (2 * delta);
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

test('the untouched surface is exactly flat, and both strokes conserve displaced volume', () => {
  const w = wavemaker();
  w.step(300, false);
  assert.equal(w.active, false);
  assert.equal(w.sample(0.7, 1).length(), 0);
  for (const down of [true, false]) {
    for (let i = 0; i < 8; i++) {
      const displacement = w.step(0.1, down);
      w.update();
      const { width, height, data } = w.texture.image;
      let volume = 0;
      for (let z = 0; z < height; z++)
        for (let x = 0; x < width; x++) {
          const wx = x === 0 || x === width - 1 ? 0.5 : 1;
          const wz = z === 0 || z === height - 1 ? 0.5 : 1;
          const i = 4 * (z * width + x);
          volume += wx * wz * data[i + 1];
          if (z % 36 === 0 && x % 60 === 0) {
            const exact = w.sample((x * poolWidth) / (width - 1), (z * poolLength) / (height - 1));
            assert.ok(exact.distanceTo(new T.Vector3().fromArray(data, i)) < 2e-7);
          }
        }
      volume *= (poolWidth * poolLength) / ((width - 1) * (height - 1));
      assert.ok(Math.abs(displacement * paddle.width * paddle.length - volume) < 1e-8);
    }
    assert.equal(w.mean, down ? modes[0].coupling * paddle.stroke : 0);
  }
  w.step(44, false);
  assert.equal(w.active, false);
  assert.equal(w.sample(1.7, 6).length(), 0);
});

test('the impulse gives the same surface at several display cadences', () => {
  const run = (hz) => {
    const w = wavemaker();
    for (let i = 0; i < hz * 3; i++) w.step(1 / hz, i < hz);
    return w.sample(1.78, centreZ - bathZ + poolLength / 2);
  };
  assert.ok(run(30).length() > 0.0001);
  for (const hz of [15, 48, 60, 90, 120, 144]) assert.ok(run(hz).distanceTo(run(30)) < 1e-10);
});

test('a pulse crosses the wetted strip and folds the reflected ray map on the west wall', () => {
  const w = wavemaker();
  const incoming = new T.Vector3(-tilt, -1, 0).normalize();
  let folded = 0,
    transmitted = 0,
    atRest = 0,
    brightest = 1;
  for (let i = 0; i <= 40; i++) {
    if (i > 0) w.step(0.2, i <= 5);
    w.update();
    const { width, height, data } = w.texture.image;
    const dx = poolWidth / (width - 1),
      dz = poolLength / (height - 1);
    const trace = (u, v) => {
      const k = (v * width + u) * 4;
      const x = u * dx - bathX - poolWidth / 2,
        z = v * dz + bathZ - poolLength / 2;
      const n = new T.Vector3(data[k], 1, data[k + 2]).normalize();
      const up = incoming.clone().reflect(n);
      const t = (-6.94 - x) / up.x;
      const wall = new T.Vector2(z + up.z * t, data[k + 1] + up.y * t);
      const c = n.dot(incoming),
        eta = 1 / waterIndex;
      const down = incoming
        .clone()
        .multiplyScalar(eta)
        .addScaledVector(n, -eta * c - Math.sqrt(1 - eta * eta * (1 - c * c)));
      const bed = landing(x, z, -1, data[k + 1], down);
      assert.ok(bed.x >= -3.8 && bed.x < -1.8);
      assert.ok(Math.abs(bed.y - centreZ) < 2.5);
      return { wall, bed };
    };
    for (let u = 145; u < 226; u += 2)
      for (let v = 76; v <= 92; v += 2) {
        const o = trace(u, v),
          a = trace(u + 1, v),
          b = trace(u, v + 1);
        const det = b.wall.sub(o.wall).cross(a.wall.sub(o.wall)) / (dx * dz);
        if (det < 0 && o.wall.y > 1 && o.wall.y < 13) folded++;
        const gain = (dx * dz) / a.bed.sub(o.bed).cross(b.bed.sub(o.bed));
        brightest = Math.max(brightest, gain);
        transmitted++;
        if (i === 0) {
          assert.ok(Math.abs(gain - 1) < 1e-8);
          assert.ok(Math.abs(det - 1 / tilt) < 1e-8);
          atRest++;
        }
      }
  }
  assert.ok(atRest > 100 && transmitted > 10000);
  assert.ok(folded > 20);
  assert.ok(brightest > 1.3);
});

test('light from the west bath reaches both sides of one ground glass below the moving carrier', async () => {
  const { groundGlass: g } = await import('../src/wake.ts');
  const { build } = await import('../src/hall.ts');
  const { architecture } = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
  architecture.updateMatrixWorld(true);
  assert.ok(g.transmission + g.reflectance <= 1);
  for (const x of [-2.63, -2.36, -2.19]) {
    const water = new T.Vector3(x, 0, centreZ);
    const target = new T.Vector3(g.x, (x - g.x) / tilt, centreZ);
    assert.ok(target.y > g.base && target.y < g.top);
    for (const eye of [water, new T.Vector3(-12.2, 1.62, centreZ)]) {
      const [hit] = new T.Raycaster(eye, target.clone().sub(eye).normalize(), 0.01, 12).intersectObject(
        architecture,
      );
      assert.ok(hit, 'missed the plate');
      const finish = hit.object.geometry.attributes.finish;
      assert.equal(finish.getW(hit.face.a), 18, 'unexpected stop at ' + hit.point.toArray());
      assert.ok(hit.point.distanceTo(target) < 0.03);
    }
  }
});
