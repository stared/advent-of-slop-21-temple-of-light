import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathWeights, slices } from '../src/roofPaths.ts';
import { roof, eastWall } from '../src/grating.ts';
import { circulation } from '../src/air.ts';

const w = 54,
  h = 30,
  d = 76;
const aperture = ((roof.x - 16) * w) / (eastWall - 16) - 0.5;
function sample(data, x, y, z, t) {
  x = Math.max(0, Math.min(w - 1, x));
  y = Math.max(0, Math.min(h - 1, y));
  const i = Math.min(w - 2, Math.floor(x)),
    j = Math.min(h - 2, Math.floor(y));
  const p = t + 2 * (i + w * (j + h * z));
  const row = (p) => data[p] * (1 - x + i) + data[p + 2] * (x - i);
  return row(p) * (1 - y + j) + row(p + 2 * w) * (y - j);
}
function reference(data, x, y, z, t, n) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    sum += sample(data, x + (aperture - x) * u, y + (h - 0.5 - y) * u, z, t);
  }
  return sum / n;
}
test('paths to the roof integrate a uniform volume and a discontinuous grid after filtering', () => {
  const data = Uint8Array.from({ length: 2 * w * h }, (_, i) => (i * 107 + (i >> 4) * 57) % 251);
  for (const x of [-0.5, 0, aperture, 26.5, 41, 53.5])
    for (const y of [-0.5, 1.3, 14, 28.5, 29.5]) {
      const taps = pathWeights(x, y, w, h);
      let sum = 0,
        value = 0;
      for (const [index, weight] of taps) {
        assert.ok(weight > 0);
        sum += weight;
        value += weight * data[2 * index];
      }
      assert.ok(Math.abs(sum - 1) < 1e-12);
      assert.ok(Math.abs(value - reference(data, x, y, 0, 0, 32768)) < 0.0001);
    }
});
test('both mist states follow the white and coloured rays, including the floor and wall faces', () => {
  const a = circulation(true);
  for (const dt of [0, 0.37, 1.4]) {
    a.update(dt);
    const volume = a.texture.image.data;
    const paths = a.columns.image.data;
    for (const i of [3, 6, 9, 21, 30, 44, 54])
      for (const j of [0, 2, 11, 30]) {
        for (const k of [0, 5, 9, 17, 21])
          for (const t of [0, 1]) {
            const index = t + 2 * (i + (w + 1) * (j + (h + 1) * k));
            const value = reference(volume, i - 0.5, j - 0.5, k + (d - slices) / 2, t, 1024);
            assert.ok(Math.abs(paths[index] - value) < 0.501);
          }
      }
  }
  a.texture.dispose();
  a.columns.dispose();
});
