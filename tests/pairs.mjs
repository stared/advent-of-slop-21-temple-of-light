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
import { acquire, cells, duration, exposureClock, frameAt, singleShot } from '../src/coincidences.ts';
import { airflow, entrainment } from '../src/entrainment.ts';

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

test('the first exposure waits at the entrance and advances independently of frame rate', () => {
  for (const fps of [20, 60, 144]) {
    const tick = exposureClock();
    assert.equal(tick(80, 32, -13).light, 0);
    assert.equal(tick(80, 32, -9).light, 1);
    for (let i = 0; i < fps * 7; i++) tick(1 / fps, 32, -6);
    const frame = tick(0, 32, -6);
    assert.equal(frame.id, 0);
    close(frame.light, 1);
    assert.equal(tick(1, 32, -20).light, 0);
    assert.equal(tick(1, 32, -9).id, -1);
  }
});

test('each replay fades, becomes sparse, and ends in isolated simultaneous detections', () => {
  let previous = Infinity;
  const shots = new Set();
  let singles = 0;
  for (let i = 0; i < duration * 100; i++) {
    const frame = frameAt(i / 100);
    assert.ok(frame.light >= 0 && frame.light <= 1);
    if (frame.id < 0 || shots.has(frame.id)) continue;
    assert.ok(frame.occupation <= previous);
    previous = frame.occupation;
    shots.add(frame.id);
    assert.ok(frame.light < 0.01);
    if (frame.occupation < 0.0001) {
      const events = acquire(table, frame.id, frame.occupation);
      assert.equal(events.length, 1);
      assert.equal(events[0].count, 1);
      assert.deepEqual(acquire(table, frame.id, frame.occupation), events);
      singles++;
    }
  }
  assert.equal(singles, 8);
  assert.equal(frameAt(duration - 1).light, 0);
  assert.equal(frameAt(duration + 10).id, 100);
});

test('air turns up from the supply without crossing the stone or creating net flow', () => {
  const h = 0.0001;
  for (const q of [
    [0.5, 0.4, -1],
    [3, 4, 2],
    [-1, 11, 1],
  ]) {
    const divergence = q.reduce((sum, _, i) => {
      const a = q.slice(),
        b = q.slice();
      a[i] += h;
      b[i] -= h;
      return sum + (airflow(...a)[i] - airflow(...b)[i]) / (2 * h);
    }, 0);
    close(divergence, 0, 1e-8);
  }
  assert.equal(airflow(5, 0, 0)[1], 0);
  assert.ok(airflow(5, 0.1, 0)[0] < 0 && airflow(0, 1, 0)[1] > 0);
  const air = entrainment();
  const data = air.texture.image.data;
  const initial = data.slice();
  air.update(0.2);
  close(air.alpha.value, 0.25);
  for (let i = 0; i < data.length; i += 2) assert.equal(data[i], initial[i + 1]);
  assert.ok(data.some((x, i) => i % 4 === 3 && x > 0));
});

test('the reflected projection finishes on a dark frame without vanishing at a doorway', () => {
  const tick = exposureClock();
  tick(3, 32, -9);
  tick(1, 32, -6);
  assert.equal(tick(0.01, 15.01, -11).light, 1);
  assert.equal(tick(0.01, 14.99, -11).light, 1);
  assert.equal(tick(0.01, 9, -11).light, 1);
  for (let i = 0; i < duration * 60; i++) tick(1 / 60, 9, -11);
  assert.equal(tick(0.01, 9, -11).light, 0);
  assert.equal(tick(3, 24, -9).light, 1);
  assert.ok(Math.abs(tick(0.5, 32, -17).light - 0.5) < 1e-6);
  assert.equal(tick(0.5, 32, -17).light, 0);
});

test('after the final pair the gate travels entirely in darkness, and the tread can release it earlier', () => {
  for (const fps of [30, 60, 120]) {
    for (const early of [false, true]) {
      const gate = eastGate();
      let opens = 0,
        stops = 0,
        released = -1;
      for (let i = 0; i < 2 * duration * fps; i++) {
        const time = i / fps;
        const frame = frameAt(time);
        const tread = early && time > 4 && time < 5;
        const side = gate(1 / fps, tread ? 24 : 32, tread ? -9 : 4, frame.release);
        if (side.release) {
          opens++;
          released = time;
        }
        if (side.settle) stops++;
        if (!early && opens > 0 && stops === 0) assert.equal(frame.light, 0);
      }
      assert.equal(opens, 1);
      assert.equal(stops, 1);
      assert.ok(early ? released < 5 : released > 60);
    }
  }
});
