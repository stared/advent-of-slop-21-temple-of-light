import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { build, obstacles, contacts } from '../src/hall.ts';
import { condensate, circulation } from '../src/air.ts';
import { directions, tilt, solarRadius } from '../src/sun.ts';
import { arrival, stride, walkSpeed, runSpeed } from '../src/motion.ts';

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

test('each threshold gives the visitor time to stop without advancing to the next event', () => {
  const advance = arrival();
  const wait = (seconds, z) => {
    let state;
    for (let i = 0; i < Math.round(120 * seconds); i++) {
      state = advance(1 / 120, contacts(0, z));
    }
    return state;
  };
  assert.equal(wait(5, 25).gap, 0);
  assert.equal(wait(4, 21).gap, 2.04);
  assert.equal(wait(10, 21).opening, 0);
  assert.equal(wait(0.8, 17).opening, 0);
  const slit = wait(1, 17).opening;
  assert.ok(slit > 0 && slit < 0.2);
  assert.equal(wait(0.5, 17).opening, slit);
  assert.equal(wait(4, 17).opening, 1);
  assert.equal(wait(30, 8.6).alignment, 0);
  assert.ok(wait(0.1, 8.4).alignment > 0);
  assert.equal(wait(5, 17).alignment, 1);
});

test('even a sprint keeps the door, iris and mirror events separate and one-shot', () => {
  const advance = arrival();
  const events = [];
  let previous = { gap: 0, opening: 0, alignment: 0 };
  let firstLight, fullLight;
  for (let i = 0; i < 1800; i++) {
    const t = i / 60;
    const z = 36 - runSpeed * Math.min(t, 24 - t);
    const state = advance(1 / 60, contacts(0, z));
    for (const cue of ['release', 'settle', 'shutter', 'shift']) if (state[cue]) events.push([cue, t]);
    for (const key of ['gap', 'opening', 'alignment']) assert.ok(state[key] >= previous[key]);
    if (state.opening > 0) firstLight ??= t;
    if (state.opening === 1) fullLight ??= t;
    previous = state;
  }
  assert.deepEqual(
    events.map(([cue]) => cue),
    ['release', 'settle', 'shutter', 'shift'],
  );
  assert.ok(firstLight > events[1][1] + 0.8);
  assert.ok(fullLight - firstLight >= 5);
  assert.ok(events[3][1] > fullLight + 1.7);
  assert.equal(previous.alignment, 1);
});

test('walking down either side aisle bypasses the brass tread', () => {
  for (const x of [-7, 7]) {
    const advance = arrival();
    advance(4, contacts(0, 21));
    advance(10, contacts(0, 16));
    for (let i = 0; i < 200; i++) {
      const state = advance(0.05, contacts(x, 16 - i * 0.1));
      assert.equal(state.alignment, 0);
      assert.equal(state.shift, false);
    }
    assert.ok(advance(0.1, contacts(0, 7.4)).shift);
  }
});

test('a volume update is independent of intermediate frame times and uses the right pools', () => {
  for (const high of [false, true]) {
    const a = circulation(high),
      b = circulation(high);
    a.update(0.95);
    for (let i = 0; i < 95; i++) b.update(0.01);
    const { width: w, height: h, data } = a.texture.image;
    assert.equal(w, high ? 48 : 60);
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
