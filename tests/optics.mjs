import { closedEdge, edgeAt, travelTime, well, segment } from '../src/oculus.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { build, obstacles, contacts } from '../src/hall.ts';
import { condensate, circulation, lightColumns, mirrorHeat } from '../src/air.ts';
import { directions, tilt, solarRadius } from '../src/sun.ts';
import { arrival, stride, walkSpeed, runSpeed } from '../src/motion.ts';

const room = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
room.setSlide(-closedEdge);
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
    assert.ok(Math.abs(sky.point.y - well.y - well.rise) < 0.001);
    assert.ok(Math.hypot(sky.point.x - well.x - tilt * well.rise, sky.point.z - well.z) < 0.11);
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
    [9, 6.88],
    [12.1, 6.88],
    [12.1, 0],
    [12.1, -6.88],
    [9, -6.88],
    [9, 0],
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
  air.columns.dispose();
});

test('the two optical paths meet at the mirror and integrate the same air in opposite directions', () => {
  const w = 60,
    h = 30,
    d = 76;
  const fog = new Uint8Array(2 * w * h * d);
  const columns = lightColumns(fog, w, h, d);
  const { data, width } = columns.texture.image;
  const mid = (width - 1) / 2;
  const at = (y, channel) => data[4 * (mid + width * (y + (h + 1) * mid)) + channel];
  fog.fill(200);
  columns.update();
  for (let y = 0; y <= h; y++) {
    assert.equal(at(y, 1), Math.round(100 * (1 - y / h)));
    assert.equal(at(y, 3), Math.round(100 * (1 + y / h)));
  }
  // One dense half-room. From the central intercept, all the haze is
  // upstream of the mirror and none can attenuate the return again.
  for (let i = 0; i < fog.length; i += 2) fog[i + 1] = (i / 2) % w < w / 2 ? 0 : 240;
  columns.update();
  assert.equal(at(h, 1), 0);
  assert.equal(at(0, 1), at(0, 3));
  assert.ok(Math.abs(at(0, 1) - 120) <= 1);
  assert.ok(Math.abs(at(h, 3) - 120) <= 1);
  assert.equal(at(h, 2), 200);
  columns.texture.dispose();
});

test('walk, sprint and coast cover the same distance at different frame rates', () => {
  function travel(hz) {
    const position = new V(),
      velocity = new V(),
      target = new V(),
      step = new V();
    for (const speed of [walkSpeed, runSpeed, 0]) {
      target.set(0, 0, -speed);
      for (let i = 0; i < hz; i++) {
        stride(velocity, target, 1 / hz, step);
        position.add(step);
      }
    }
    return position;
  }
  for (const hz of [24, 30, 60, 90, 120, 144]) assert.ok(travel(hz).distanceTo(travel(240)) < 1e-10);
  assert.ok(Math.abs(travel(60).z + walkSpeed + runSpeed) < 0.001);
});

test('entry activates one uninterrupted slide, even if the visitor waits at the entrance', () => {
  const advance = arrival();
  const wait = (seconds, z, x = 0) => {
    let state;
    for (let i = 0; i < Math.round(120 * seconds); i++) state = advance(1 / 120, contacts(x, z));
    return state;
  };
  assert.equal(wait(5, 25).gap, 0);
  assert.equal(wait(4, 21).gap, 2.04);
  assert.equal(wait(10, 21).opening, 0);
  assert.equal(wait(1.35, 17).opening, 0);
  let edge = wait(0.35, 17).edge;
  assert.ok(edge > -well.radius && edge < -well.mirror);
  for (let j = 0; j < 46; j++) {
    const next = wait(0.25, 17).edge;
    assert.ok(Math.abs((next - edge) * 4 - well.speed) < 1e-10);
    edge = next;
  }
  assert.equal(wait(2, 17).parked, true);
  assert.equal(wait(0.5, 8).edge, -closedEdge);
  assert.equal(wait(3, 21).opening, 1);
});

test('a sprint starts the shutter independently of the door stop, even when doubling back', () => {
  for (const hz of [15, 30, 60, 120])
    for (const x of [0, -7, 7]) {
      const tick = arrival();
      const events = [];
      let prior = closedEdge,
        first,
        last;
      for (let i = 0; i < hz * 30; i++) {
        const t = i / hz;
        const z = 36 - runSpeed * Math.min(t, 12 - t);
        const state = tick(1 / hz, contacts(z < 17 ? x : 0, z));
        for (const cue of ['release', 'settle', 'shutter', 'seated']) if (state[cue]) events.push(cue);
        assert.ok(state.edge >= prior);
        if (state.opening > 0) first ??= t;
        if (state.opening === 1) last ??= t;
        prior = state.edge;
      }
      assert.deepEqual(events, ['release', 'shutter', 'settle', 'seated']);
      assert.ok(Math.abs(last - first - (2 * well.radius) / well.speed) <= 1 / hz);
    }
});

test('the first reflection is delayed by the distance to the mirror alone', () => {
  const edgeTime = (r) => travelTime / 2 - r / well.speed;
  const start = edgeTime(well.radius);
  const first = edgeTime(well.mirror);
  assert.ok(first - start > 3.4);
  assert.ok(Math.abs(edgeAt(first) + well.mirror) < 1e-10);
  for (let j = 0; j <= 200; j++) {
    const t = (j / 200) * travelTime;
    const edge = edgeAt(t);
    const current = segment(well.radius, edge);
    const other = segment(well.radius, edgeAt(travelTime - t));
    assert.ok(Math.abs(current.fraction + other.fraction - 1) < 1e-10);
    assert.ok(Math.abs(current.fraction * current.centre - other.fraction * other.centre) < 1e-10);
    assert.ok(Number.isFinite(current.centre) && current.centre <= edge + well.runout + 1e-8);
  }
});

test('the anti-dew bed supplies heat only locally and does not create moisture', () => {
  assert.ok(mirrorHeat(0, 0, -7.5) > 4);
  assert.ok(mirrorHeat(0, 4, -7.5) < 0.06);
  assert.ok(mirrorHeat(3, 0, -7.5) < 0.001);
  assert.equal(condensate(0.5, mirrorHeat(0, 0, -7.5)), 0);
  for (let j = 0; j <= 100; j++) assert.ok(condensate(j / 100, 1) <= condensate(j / 100));
});

test('a volume update is independent of intermediate frame times and uses the right pools', () => {
  for (const high of [false, true]) {
    const a = circulation(high),
      b = circulation(high);
    a.update(0.95);
    for (let i = 0; i < 95; i++) b.update(0.01);
    const { width: w, height: h, data } = a.texture.image;
    assert.equal(w, high ? 54 : 60);
    assert.ok(Buffer.from(data).equals(Buffer.from(b.texture.image.data)));
    const water = [];
    const source = Math.round(condensate(Math.round(0.93 * 1024) / 1024) * 390000);
    const row = high ? 14 : 21;
    const sample = (x) => data[(row * w * h + x) * 2 + 1];
    for (const x of high ? [12, 30] : [24, 35]) assert.equal(sample(x), source);
    assert.notEqual(sample(high ? 21 : w / 2), source);
    for (let z = 0; z < 76; z++)
      for (let x = 0; x < w; x++) {
        const index = 2 * (z * h * w + x) + 1;
        if (data[index] === 0) continue;
        const roof = index + 2 * (h - 1) * w;
        assert.equal(data[roof], 0);
        water.push(index);
      }
    assert.ok(water.length > 0);
    a.texture.dispose();
    b.texture.dispose();
  }
});
