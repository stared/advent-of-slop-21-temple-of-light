import { test } from 'node:test';
import { enclosure } from '../src/courtLight.ts';
import { dry } from '../src/transport.ts';
import assert from 'node:assert/strict';
import * as T from 'three';
import { structure } from '../src/court.ts';
import { court } from '../src/courtPlan.ts';
import { belt, path, normalAt, radiusAt, outerRadius, roof, roofY } from '../src/horizon.ts';
import { imageRadius } from '../src/pairs.ts';

const room = structure(new T.MeshBasicMaterial({ side: T.DoubleSide }));
const v = (x, y, z) => new T.Vector3(court.x + x, y, court.z + z);
const plate = v(0, court.height, 0);
const onWall = (a, y) => v(radiusAt(y) * Math.sin(a), y, radiusAt(y) * Math.cos(a));
function first(start, ray) {
  const hit = new T.Raycaster(start, ray, 0.00001).intersectObject(room)[0];
  assert.ok(hit, JSON.stringify([start, ray]));
  hit.kind = hit.object.geometry.attributes.finish.getW(hit.face.a);
  return hit;
}
function close(a, b, t = 1e-8) {
  assert.ok(Math.abs(a - b) < t, a + ' vs ' + b);
}
test('all paths from the centre of the overhead image to the court axis have the same length', () => {
  close(radiusAt(belt.foot), belt.radius);
  for (let i = 0; i < 1000; i++) {
    const y = T.MathUtils.lerp(belt.foot, belt.top, i / 999);
    const a = 1.5 * Math.sin(i * 2.39);
    const point = onWall(a, y);
    const ray = point.clone().sub(plate).normalize();
    const reflected = ray.reflect(normalAt(y, a));
    close(reflected.y, 0);
    const f = v(0, y, 0);
    close(point.distanceTo(plate) + point.distanceTo(f), path);
    close(point.addScaledVector(reflected, radiusAt(y)).distanceTo(f), 0);
    assert.ok(roofY(radiusAt(y)) > y);
  }
  assert.ok(roof.grade < (court.height - belt.top) / (outerRadius - imageRadius));
});
test('the last millimetres of the image reach the full curved wall without clipping a roof joint', () => {
  for (const a of [-1.4, -0.499, 0.009, 1.3])
    for (const y of [belt.foot + 0.002, 3.8, 6.51, belt.top - 0.004]) {
      const target = onWall(a, y);
      for (const delta of [0, 0.15, 0.68, 1.73, 2.1, Math.PI]) {
        const source = v(imageRadius * Math.sin(a + delta), court.height, imageRadius * Math.cos(a + delta));
        const ray = target.clone().sub(source).normalize();
        const hit = first(source, ray);
        assert.equal(hit.kind, belt.part, JSON.stringify([a, y, delta, hit.point]));
        close(hit.point.distanceTo(target), 0, 0.003);
      }
    }
});
test('interpolated mesh normals map each horizontal sight line back to the middle of the ceiling', () => {
  for (let i = 0; i < 36; i++) {
    const a = 1.55 * Math.sin(i * 2.481),
      y = belt.foot + 0.01 + ((i + 0.5) * (belt.top - belt.foot - 0.02)) / 36;
    const eye = v(0, y, 0);
    const d = new T.Vector3(Math.sin(a), 0, Math.cos(a));
    const hit = first(eye, d);
    assert.equal(hit.kind, belt.part);
    const reflected = d.reflect(hit.normal.normalize());
    const onward = first(hit.point, reflected);
    assert.equal(onward.kind, 4);
    close(onward.point.distanceTo(plate), 0, 0.001);
  }
});

test('the finite diffuse mesh exchanges flux reciprocally and loses energy into doors and dry air', () => {
  const walls = enclosure();
  let total = 0,
    area = 0,
    rho = 0;
  const exchange = (a, b) => {
    if (a === b) return 0;
    const d = b.p.clone().sub(a.p);
    const r2 = d.lengthSq();
    const cosines = (Math.max(0, d.dot(a.n)) * Math.max(0, -d.dot(b.n))) / r2;
    return (cosines * Math.exp(-dry * Math.sqrt(r2)) * b.area) / (Math.PI * r2 + 0.5 * (a.area + b.area));
  };
  for (const a of walls) {
    close(a.n.length(), 1);
    let sum = 0;
    for (const b of walls) {
      const f = exchange(a, b);
      close(a.area * f, b.area * exchange(b, a), 1e-12);
      sum += f;
    }
    assert.ok(sum > 0 && sum < 1, 'hemispherical weight ' + sum);
    area += a.area;
    total += a.area * sum;
    rho = Math.max(rho, sum * Math.max(...a.colour.toArray()));
  }
  assert.ok(total / area > 0.85 && total / area < 0.95);
  assert.ok(rho < 0.8);
});
