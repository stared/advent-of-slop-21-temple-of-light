import { eastGate } from '../src/route.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {
  angleInAir,
  colour,
  conjugates,
  cut,
  daughter,
  imageRadius,
  meanImage,
  mismatch,
  modes,
  pairSource,
  phaseWeight,
  pump,
  scale,
  spread,
  thickness,
  transverse,
  windowNm,
} from '../src/pairs.ts';
import { acquire, cells, exposures, transmission, exposureClock, singleShot } from '../src/coincidences.ts';
import { court, tracks } from '../src/courtPlan.ts';

const table = modes();
function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
}
function seed(state) {
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

test('type I BBO is collinear at degeneracy and disperses unequal frequencies around that axis', () => {
  close(pump, 0.405);
  close((cut * 180) / Math.PI, 28.85055, 0.00001);
  const degenerate = conjugates(0);
  close(degenerate.signal, 0.81);
  close(degenerate.idler, 0.81);
  close(transverse(degenerate.a, degenerate.b), 0);
  close(mismatch(degenerate.a, degenerate.b, 0), 0);
  assert.equal(colour(daughter).length(), 0);
  const { signal, idler, a, b } = conjugates(daughter / 0.55 - 1);
  close(idler, 1.536207, 0.000001);
  const q2 = transverse(a, b);
  close(mismatch(a, b, q2), 0);
  close(Math.sqrt(q2), 0.1481, 0.0001);
  const s = angleInAir(signal, Math.sqrt(q2)),
    i = angleInAir(idler, Math.sqrt(q2));
  assert.ok(i > s && s > 0);
  close(Math.sin(s) / signal, Math.sin(i) / idler);
  close(phaseWeight(0), 1);
  close(phaseWeight(1 / thickness), 0);
  close(phaseWeight(0.5 / thickness), 4 / Math.PI ** 2);
});

test('each accepted mode is in both fields and the annulus integrates the visible photon energies', () => {
  let last = 0;
  const total = new Vector3();
  for (const { signal, idler, q, weight } of table) {
    assert.ok(weight > last && weight <= 1);
    assert.ok(signal * 1000 >= windowNm[0] && signal * 1000 <= windowNm[1]);
    close(1 / signal + 1 / idler, 1 / pump);
    assert.ok(q * signal <= 0.1 && q * idler <= 0.5);
    assert.equal(colour(idler).length(), 0);
    total.addScaledVector(colour(signal), weight - last);
    last = weight;
  }
  close(last, 1);
  const image = meanImage(table, 384);
  const energy = new Vector3();
  image.forEach((v, i) => energy.addScaledVector(v, (2 * i + 1) / image.length ** 2));
  assert.ok(energy.distanceTo(total) < 0.0002);
  assert.ok(image[0].length() < image[210].length() * 0.01);
  assert.ok(image[210].x > image[210].y && image[330].x < image[330].y);
  assert.ok(image.at(-1).length() < 0.02);
});

test('the measured sum of transverse momenta has the finite width of the pump', () => {
  const emit = pairSource(table, seed(294));
  const n = 30000;
  let xx = 0,
    yy = 0,
    xy = 0,
    mean = 0,
    second = 0;
  for (let i = 0; i < n; i++) {
    const { a, b, count } = emit(1.8);
    close(1 / a.lambda + 1 / b.lambda, 1 / pump);
    for (const site of [a, b]) assert.ok(Math.hypot(site.x, site.y) < imageRadius);
    const x = (a.x + b.x) / scale,
      y = (a.y + b.y) / scale;
    xx += x * x;
    yy += y * y;
    xy += x * y;
    mean += count;
    second += count * (count - 1);
  }
  close(Math.sqrt(xx / n) / (2 * spread), 1, 0.02);
  close(Math.sqrt(yy / n) / (2 * spread), 1, 0.02);
  close(xy / Math.sqrt(xx * yy), 0, 0.02);
  close(mean / n, 1.8, 0.05);
  close((n * second) / (mean * mean), 2, 0.08);
});

test('empty exposures are skipped without changing thermal multiplicity in occupied gates', () => {
  const random = seed(552);
  const emit = pairSource(table, random);
  for (const occupation of [0.000049, 0.00052, 0.0032]) {
    let pairs = 0;
    const shots = 3200;
    for (let i = 0; i < shots; i++) {
      const frame = singleShot(occupation, random, emit);
      assert.ok(frame.length > 0);
      for (const event of frame) pairs += event.count;
    }
    const p0 = (1 + occupation) ** -cells;
    close(pairs / shots / ((cells * occupation) / (1 - p0)), 1, 0.03);
  }
});

test('the two entrances sustain the long exposure until a visitor walks inward', () => {
  for (const x of [24, 32]) {
    const tick = exposureClock();
    assert.equal(tick(80, x, -13).light, 0);
    assert.equal(tick(80, x, -9).light, 1);
    assert.equal(tick(150, x, -6).station, -1);
    assert.equal(tick(2, 32, -20).light, 0);
  }
});
test('the rings select the same gains in either direction at every cadence', () => {
  for (const fps of [20, 60, 144]) {
    const tick = exposureClock();
    tick(3, 32, -9);
    const visit = (i) => {
      const z = court.z - (tracks[i] ?? 11) + 0.4;
      for (let f = 0; f < fps; f++) tick(1 / fps, court.x, z);
      const frame = tick(0, court.x, z);
      assert.equal(frame.station, i);
      assert.equal(frame.occupation, exposures[i]?.occupation ?? 0);
      assert.equal(frame.release, i === tracks.length - 1);
      return frame;
    };
    for (let i = 0; i < tracks.length; i++) {
      const first = visit(i);
      assert.equal(first.light, 1);
      const next = tick(exposures[i].period + 0.08, 32, court.z - tracks[i] + 0.4);
      assert.equal(next.id, first.id + 1);
      assert.equal(next.station, i);
    }
    for (let i = tracks.length - 2; i >= -1; i--) visit(i);
  }
});
test('small movements along a joint do not switch gains', () => {
  const tick = exposureClock();
  tick(3, 32, -7);
  for (let i = 0; i < tracks.length; i++) {
    const z = court.z - tracks[i];
    assert.equal(tick(0.6, 32, z + 0.02).station, i - 1);
    assert.equal(tick(0.6, 32, z + 0.06).station, i);
    assert.equal(tick(0.6, 32, z - 0.02).station, i);
  }
});
test('every selected last exposure is one complete pair, reproducible by frame id', () => {
  for (let i = 0; i < 256; i++) {
    const gain = exposures.at(-1).occupation;
    const events = acquire(table, i, gain);
    assert.deepEqual(acquire(table, i, gain), events);
    assert.equal(events.length, 1);
    const [{ a, b, count }] = events;
    assert.equal(count, 1);
    assert.ok(a.lambda < daughter && b.lambda > daughter);
    close(1 / a.lambda + 1 / b.lambda, 1 / pump);
  }
});
test('the shortcut releases once from either the visitor tread or remote control', () => {
  for (const x of [24, 32]) {
    const gate = eastGate();
    let starts = 0,
      stops = 0;
    for (let i = 0; i < 600; i++) {
      const event = gate(1 / 60, x, -9, x === 32);
      starts += +event.release;
      stops += +event.settle;
    }
    assert.equal(starts, 1);
    assert.equal(stops, 1);
  }
});

test('the adjustable stop transmits the pump field that corresponds to each occupation', () => {
  let last = Infinity;
  for (const { occupation } of exposures) {
    const value = transmission(occupation);
    assert.ok(value < last && value > 0 && value <= 1);
    const field = Math.sqrt(value) * Math.asinh(Math.sqrt(exposures[0].occupation));
    close(Math.sinh(field) ** 2, occupation);
    last = value;
  }
});

test('running across the rings skips intermediate shots without flashing or queuing them', () => {
  for (const fps of [20, 30, 60, 144]) {
    const tick = exposureClock();
    tick(3, 32, -9);
    const changes = [];
    let id = -1;
    for (let i = 0; i < fps * 4; i++) {
      const frame = tick(1 / fps, 32, Math.min(4, -6 + (3.95 * i) / fps));
      if (frame.id !== id) {
        changes.push(i / fps);
        id = frame.id;
      }
    }
    assert.ok(changes.length >= 2 && changes.length <= 4);
    for (let i = 1; i < changes.length; i++) assert.ok(changes[i] - changes[i - 1] >= 0.78);
    const held = tick(0.1, 32, 4);
    assert.equal(held.station, tracks.length - 1);
    assert.equal(held.light, 1);
  }
});
