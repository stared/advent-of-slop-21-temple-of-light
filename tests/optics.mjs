import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { build, obstacles } from '../src/hall.ts';
import { condensate, circulation } from '../src/air.ts';
import { directions, tilt, solarRadius } from '../src/sun.ts';

const room = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
room.hall.updateMatrixWorld(true);
const V = T.Vector3;

test('all solar directions are inside the disc and sample its outer annulus', () => {
  const centre = new V(tilt, 1, 0);
  const angles = directions.map(({ x, y }) => new V(x, 1, y).angleTo(centre));
  assert.ok(Math.max(...angles) <= solarRadius);
  assert.ok(Math.max(...angles) > 0.97 * solarRadius);
  const inner = angles.filter((a) => a < solarRadius / 2);
  assert.equal(inner.length, directions.length / 4);
});

test('the sampled shadow widens with caster height in both directions', () => {
  for (const axis of ['x', 'y']) {
    const slopes = directions.map((d) => d[axis]);
    const width = (height) => height * (Math.max(...slopes) - Math.min(...slopes));
    assert.equal(width(0), 0);
    assert.ok(width(1.8) > 0.016 && width(1.8) < 0.024);
    assert.ok(width(15) > 0.14 && width(15) < 0.2);
  }
});

test('the solar rays can reach the mirror and return to the fluted wall', () => {
  const start = new V(0, 0.001, -7.5);
  for (const { x, y } of directions) {
    const towardSky = new V(x, 1, y).normalize();
    const sky = new T.Raycaster(start, towardSky).intersectObject(room.architecture)[0];
    assert.ok(Math.abs(sky.point.y - 15) < 0.001);
    assert.ok(Math.hypot(sky.point.x - 9.3, sky.point.z + 7.5) < 0.11);
    const outgoing = towardSky.negate().reflect(new V(0, 1, 0));
    const wall = new T.Raycaster(start, outgoing).intersectObject(room.architecture)[0];
    assert.ok(wall.point.x > -7.18 && wall.point.x < -6.8);
    assert.ok(wall.point.y > 10.9 && wall.point.y < 11.8);
  }
});

test('the approach has clear lines of sight to the aperture, disc and return', () => {
  for (const z of [16, 11, 6, 2]) {
    for (const x of [-1, 0, 1]) {
      const eye = new V(x, 1.62, z);
      for (const target of [new V(9.3, 15, -7.5), new V(0, 0, -7.5), new V(-6.8, 11.1, -7.5)]) {
        const d = target.clone().sub(eye);
        const ray = new T.Raycaster(eye, d.clone().normalize(), 0, d.length() - 0.001);
        assert.equal(ray.intersectObject(room.architecture).length, 0);
      }
    }
  }
});

test('a walking route connects the mirror, wall and both galleries', () => {
  const route = [
    [0, 17],
    [0, -7.5],
    [0, -16],
    [-10.5, -16],
    [-10.5, 0],
    [-10.5, 4.5],
    [-7, 4.5],
    [-7, 0],
    [9, 0],
    [9, 6.1],
    [12.1, 6.1],
    [12.1, 0],
  ];
  for (let i = 1; i < route.length; i++) {
    const [a, b] = route[i - 1];
    const [c, d] = route[i];
    for (let j = 0; j <= 250; j++) {
      const x = a + ((c - a) * j) / 250,
        z = b + ((d - b) * j) / 250;
      assert.ok(
        !obstacles.some(([u, v, w, h]) => Math.abs(x - u) < w + 0.32 && Math.abs(z - v) < h + 0.32),
        `blocked at ${x} ${z}`,
      );
    }
  }
});

test('mixing makes droplets and sustained circulation keeps moisture in the hall', () => {
  assert.equal(condensate(0), 0);
  assert.equal(condensate(1), 0);
  assert.ok(condensate(0.5) > 0.0006 && condensate(0.5) < 0.0008);
  const air = circulation();
  const data = air.texture.image.data;
  const before = data.slice();
  air.update(75);
  const average = data.reduce((a, b) => a + b) / data.length;
  assert.ok(average > 20 && average < 120);
  assert.notDeepEqual(data, before);
  air.texture.dispose();
});
