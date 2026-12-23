import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stroke } from '../src/drive.ts';
import { cell, tray, trayDepth, impacts } from '../src/impact.ts';
import { plume } from '../src/spray.ts';
import { arches, critical, guidedFan, schedule } from '../src/jet.ts';
import { gravity, flight, rainSequence } from '../src/scan.ts';
import { channel, northGate } from '../src/route.ts';
import { spectralStrips, solarSpectrum, eastWall } from '../src/grating.ts';
import { Vector3, Vector4 } from 'three';
import { foldedFootprint } from '../src/crossing.ts';
import { sunlight } from '../src/eclipse.ts';

const maximum = (field) => field.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const amount = (field) => field.reduce((sum, h) => sum + h, 0);

test('doors start locally, reach constant speed and settle with no overshoot', () => {
  const north = northGate();
  for (const z of [-76, -55, -28, -19, -15]) assert.equal(north(8, 0, z).gap, 0);
  assert.ok(north(0.01, 0, -15.2).release);
  for (const [length, duration, ramp] of [
    [2.24, 3.2, 0.48],
    [2.04, 3.02, 0.48],
    [5.16, 4.62, 0.58],
    [Math.PI, 6.6, 0.96],
  ]) {
    const x = (t) => stroke(t, length, duration, ramp);
    assert.equal(x(0), 0);
    assert.equal(x(duration), length);
    assert.ok(x(0.0001) < 1e-10);
    for (let i = 0; i < 100; i++) {
      const t = (duration * i) / 100;
      assert.ok(x(t) <= x(t + 0.01));
      assert.ok(Math.abs(x(t) + x(duration - t) - length) < 1e-10);
      if (t >= ramp && t + 0.01 <= duration - ramp)
        assert.ok(Math.abs((x(t + 0.01) - x(t)) / 0.01 - length / (duration - ramp)) < 1e-9);
    }
  }
});

test('sprinting or hesitating on the threshold preserves the order of water, impact and projection', () => {
  for (const fps of [30, 60, 144]) {
    const next = rainSequence();
    assert.deepEqual(next(60, false, false), { flow: 0, time: 0 });
    for (let i = 1; i <= fps * 4; i++) {
      const { time, flow } = next(1 / fps, i === 1, i === fps);
      assert.ok(Math.abs(time - Math.max(0, flow - flight(0) - 1.3)) < 1e-9);
    }
    const reset = next(0, false, true, true);
    assert.equal(reset.time, 0);
    assert.ok(reset.flow > 3.99);
    assert.ok(next(0.1, false, false).time > 0);
  }
  const linger = rainSequence();
  assert.equal(linger(20, true, false).time, 0);
  assert.equal(linger(0.01, true, true).time, 0.01);
});

test('a local impulse travels at shallow-water speed and dissipates without adding water', () => {
  const pool = tray([0, 0, 2, 2]);
  const n = 4 / cell;
  const centre = n * (n / 2) + n / 2;
  pool.hit(cell * 0.5, cell * 0.5, 0.003);
  pool.tick();
  assert.ok(pool.height[centre] < 0);
  assert.equal(pool.height[centre + 4], 0);
  const initial = maximum(pool.height);
  for (let i = 1; i < 60; i++) pool.tick();
  const line = pool.height.slice(centre, centre + n / 2).map(Math.abs);
  const crest = line.indexOf(maximum(line)) * cell;
  assert.ok(Math.abs(crest - Math.sqrt(gravity * trayDepth)) < 2 * cell);
  assert.ok(Math.abs(amount(pool.height)) < 1e-8);
  pool.publish();
  const data = pool.texture.image.data;
  assert.equal(data[4 * centre + 1], pool.height[centre]);
  for (let i = 0; i < 240; i++) pool.tick();
  assert.ok(maximum(pool.height) < initial / 30);
  assert.ok(Math.abs(amount(pool.height)) < 1e-8);
});

test('the raised header blocks waves and spray injection', () => {
  const air = plume(2, -61.5, 4, 9);
  const water = tray(channel, true, air);
  water.hit(3.45, -57, 0.005);
  water.tick();
  air.step(6);
  assert.equal(maximum(water.height), 0);
  assert.equal(maximum(air.texture.image.data), 0);
  water.hit(4.05, -57, 0.003);
  for (let i = 0; i < 90; i++) water.tick();
  const nx = Math.round((2 * channel[2]) / cell);
  assert.ok(maximum(water.height) > 0);
  assert.ok(
    water.height.every((h, i) => i % nx >= Math.floor((3.45 - channel[0] + channel[2]) / cell) || h === 0),
  );
});

test('mist rises only from wet impacts and clears after the source stops', () => {
  const air = plume(0, 0, 4, 4);
  for (let i = 1; i <= 60; i++) air.step(i);
  const data = air.texture.image.data;
  assert.equal(amount(data), 0);
  air.splash(2, 2, 0.29);
  air.step(66);
  assert.ok(maximum(data) > 0);
  assert.equal(maximum(data.subarray(16 * 16 * 2 * 2)), 0);
  for (let i = 67; i <= 90; i++) air.step(i);
  assert.ok(maximum(data.subarray(16 * 16 * 2 * 2)) > 0);
  for (let i = 91; i <= 600; i++) air.step(i);
  assert.equal(maximum(data), 0);
});

test('the exact same landings drive the surface and spray across different render rates', () => {
  const w = impacts(),
    other = impacts();
  w.advance(flight(0) - 0.001, schedule[0].duration + 0.2);
  assert.equal(maximum(w.basin.height), 0);
  assert.equal(maximum(w.trough.height), 0);
  w.advance(4, 4);
  for (let i = 1; i <= 4 * 144; i++) other.advance(i / 144, i / 144);
  for (const k of ['basin', 'trough']) {
    assert.ok(maximum(w[k].height) > 0);
    assert.ok(maximum(w[k].height) < trayDepth * 0.25);
    assert.deepEqual(w[k].height, other[k].height);
    assert.ok(Math.abs(amount(w[k].height)) < 0.00001);
  }
  for (const k of ['rainCloud', 'jetCloud']) {
    const data = w[k].texture.image.data;
    assert.ok(maximum(data) > 0);
    assert.deepEqual(data, other[k].texture.image.data);
  }
});

test('every ray of the finite fan reaches its receiving mouth by total internal reflection', () => {
  for (const { rise, angle } of arches) {
    const bundle = guidedFan(rise, angle);
    assert.equal(amount(bundle.map((x) => x.weight)), 1);
    for (const { path } of bundle) {
      assert.equal(path.at(-1).u, 1);
      assert.ok(path.slice(1, -1).every((hit) => hit.incidence > critical));
    }
  }
});

test('the diffuse spectrum accounts for the complete dispersed band exactly once', () => {
  const { patches, energy } = spectralStrips();
  const table = solarSpectrum();
  const sum = new Vector3();
  for (const [i, p] of patches.entries()) {
    assert.ok(p.z > 0);
    assert.ok(p.w ? p.x === eastWall && p.y > 0 : p.x < eastWall && p.y === 0);
    sum.add(energy[i]);
  }
  const expected = new Vector3().fromArray(table, table.length - 4).sub(new Vector3().fromArray(table, 0));
  assert.ok(sum.distanceTo(expected) < 1e-7);
});

test('the return shutter admits only the exposed portion of the reflected solar beam', () => {
  const footprint = foldedFootprint(sunlight, -41);
  const old = footprint(2.4, new Vector4());
  assert.equal(old.w, 0);
  for (let i = 1; i <= 240; i++) {
    const current = footprint(2.4 + i * 0.01, new Vector4());
    assert.ok(current.w >= old.w && current.w <= 1);
    if (current.w > 0) {
      assert.ok(Math.abs(current.z + 41) < 1e-8);
      assert.ok(current.x < 0 && current.x > -5.52);
      assert.ok(current.y > 2.25 && current.y < 5);
    }
    old.copy(current);
  }
  assert.equal(old.w, 1);
  assert.ok(footprint(3.55, new Vector4()).x > old.x + 0.5);
});

test('intermediate frames show continuous height, slope and foam without advancing the simulation', () => {
  const pool = tray([0, 0, 1, 1]);
  pool.hit(0, 0, 0.005);
  pool.tick();
  const field = pool.texture.image.data;
  pool.publish(1);
  const a = field.slice();
  pool.tick();
  const second = pool.height.slice();
  pool.publish(1);
  const b = field.slice();
  pool.publish(0.5);
  for (let i = 0; i < field.length; i++) assert.ok(Math.abs(field[i] - (a[i] + b[i]) * 0.5) < 1e-7);
  assert.deepEqual(pool.height, second);
});
