import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import {
  bathX,
  bathZ,
  depth,
  frontWidth,
  poolLength,
  poolWidth,
  paddle,
  southPaddle,
  returnBasin,
  westBank,
  coping,
  wavemaker,
} from '../src/wake.ts';
import { indexOfWater } from '../src/bow.ts';
import { waveAtlas, sunBasin } from '../src/wake.ts';
import { bands, absorption } from '../src/basin.ts';
import { waterIndex, critical } from '../src/jet.ts';
import { intake, opal, drawStone, onStone, tideValve, returnArea, silver } from '../src/cistern.ts';
import { sourceRange, delivered, outletArea, strandLength, crossing, leakage } from '../src/returnLight.ts';
import { directions } from '../src/sun.ts';
import { sunlight, homecoming, changeover } from '../src/eclipse.ts';
import { build, obstacles } from '../src/hall.ts';

test('both edges of every returned solar bundle fall inside the collecting face', () => {
  const facet = new T.Vector3(-Math.sin(silver.tilt), Math.cos(silver.tilt), 0);
  assert.ok(intake.x - intake.width / 2 > westBank + paddle.width);
  for (const nm of [380, 460, 550, 630, 740]) {
    const waterIndex = indexOfWater(nm);
    const critical = Math.asin(1 / waterIndex);
    for (const d of [...directions, ...sunlight]) {
      const ray = new T.Vector3(-d.x, -1, -d.y).normalize().divideScalar(waterIndex);
      ray.y = -Math.sqrt(1 - ray.x ** 2 - ray.z ** 2);
      const up = ray.clone().reflect(facet);
      assert.ok(up.y > 0 && up.y < Math.cos(critical));
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          const point = new T.Vector3(silver.x + s * silver.half, -depth, silver.z + (t * silver.length) / 2);
          const entry = point.clone().addScaledVector(ray, depth / ray.y);
          assert.ok(entry.x + coping.top * d.x < westBank + poolWidth);
          const out = point.addScaledVector(up, depth / up.y);
          up.y *= -1;
          out.addScaledVector(up, -depth / up.y);
          up.y *= -1;
          assert.ok(Math.abs(out.x - intake.x) < intake.width / 2);
          assert.ok(Math.abs(out.z - intake.z) < intake.length / 2);
          assert.ok(Math.abs(out.y + depth) < 1e-10);
        }
    }
  }
});
test('the collector seen across the pool and through the insert is the same site', () => {
  // Look perpendicular to the walkway. Two rays from the same eye
  // cross the water 1.48 m apart and meet within one millimetre.
  const eye = new T.Vector3(-0.9, 1.62, silver.z);
  function bedAt(x) {
    const at = new T.Vector3(x, 0, silver.z);
    const d = at.clone().sub(eye).normalize();
    assert.ok(x + (coping.top * d.x) / d.y < westBank + poolWidth);
    d.x /= waterIndex;
    d.y = -Math.sqrt(1 - d.x ** 2);
    return { point: at.addScaledVector(d, -depth / d.y), d };
  }
  const direct = bedAt(-3.571);
  const { point, d } = bedAt(-2.093);
  assert.ok(Math.abs(point.x - silver.x) < silver.half);
  d.reflect(new T.Vector3(-Math.sin(silver.tilt), Math.cos(silver.tilt), 0));
  assert.ok(Math.acos(d.y) > critical);
  point.addScaledVector(d, depth / d.y);
  d.y *= -1;
  point.addScaledVector(d, -depth / d.y);
  assert.ok(point.distanceTo(direct.point) < 0.001);
  assert.ok(Math.abs(point.x - intake.x) < 0.001);
});

test('an incident ray at the least favourable visible wavelength remains inside at rest', () => {
  const facet = new T.Vector3(-Math.sin(silver.tilt), Math.cos(silver.tilt), 0);
  assert.deepEqual(bands, [630, 550, 460].map(indexOfWater));
  for (let wavelength = 380; wavelength <= 740; wavelength += 5) {
    const n = indexOfWater(wavelength);
    for (let i = 0; i < 360; i += 2) {
      const theta = (0.53 * Math.PI) / 360;
      const axis = new T.Vector3(-0.62, -1, 0).normalize();
      const a = (i * Math.PI) / 180;
      const dir = axis
        .clone()
        .multiplyScalar(Math.cos(theta))
        .addScaledVector(new T.Vector3(-axis.y, axis.x, 0), Math.sin(theta) * Math.cos(a))
        .addScaledVector(new T.Vector3(0, 0, 1), Math.sin(theta) * Math.sin(a));
      dir.divideScalar(n);
      dir.y = -Math.sqrt(1 - dir.x ** 2 - dir.z ** 2);
      const out = dir.reflect(facet);
      assert.ok(Math.acos(out.y) - Math.asin(1 / n) > 0.003);
    }
  }
});
test('total reflection, normal reflection and escape coexist under one free surface', () => {
  const n = waterIndex;
  const gap = 2 * depth;
  const criticalRadius = gap / Math.sqrt(n * n - 1);
  assert.ok(Math.abs(criticalRadius - 1.497595) < 0.00001);
  function ray(x) {
    const distance = Math.hypot(gap, x);
    const c = gap / distance,
      t = Math.sqrt(Math.max(0, 1 - ((n * x) / distance) ** 2));
    const reflectance = 0.5 * (((n * c - t) / (n * c + t)) ** 2 + ((c - n * t) / (c + n * t)) ** 2);
    return { reflectance, distance, gain: reflectance * ((opal.radius * c) / distance) ** 2 };
  }
  assert.ok(Math.abs(ray(0).reflectance - 0.02037) < 0.00001);
  assert.ok(ray(criticalRadius * 0.99).reflectance < 1);
  assert.ok(ray(criticalRadius * 1.001).reflectance === 1);
  assert.ok(ray(criticalRadius * 1.001).gain > ray(0).gain * 9);
  // The secondary image from a diffuse receiver has a spread in
  // both coordinates. Opposing critical rays can return to the source.
  let lo = Infinity,
    hi = 0;
  for (let i = 0; i <= 180; i++) {
    const a = (i * Math.PI) / 180;
    const radius = criticalRadius * Math.hypot(1 + Math.cos(a), Math.sin(a));
    lo = Math.min(lo, radius);
    hi = Math.max(hi, radius);
  }
  assert.ok(lo < 1e-8 && Math.abs(hi - 2 * criticalRadius) < 1e-10);
  assert.ok(absorption[0] > absorption[1] && absorption[1] > absorption[2]);
});
test('the fibre run spends only the collected light and cannot shorten its own route', () => {
  const face = intake.length * intake.width;
  assert.ok(crossing.glass < depth && crossing.glass > 0 && crossing.index > 1);
  assert.ok(crossing.halfLength === -bathZ - poolLength / 2);
  assert.ok(Math.abs(crossing.x - opal.x) + 0.057 < crossing.half);
  assert.ok(Math.abs(crossing.x - intake.x) + 0.057 < crossing.half);
  assert.ok(outletArea < face);
  assert.ok(strandLength >= Math.hypot(intake.x - opal.x, intake.z - opal.z));
  const start = intake.collection * intake.coupling;
  const trapped = start * Math.exp(-strandLength * (intake.loss + leakage));
  const side = ((start - trapped) * leakage) / (leakage + intake.loss);
  const absorbed = ((start - trapped) * intake.loss) / (leakage + intake.loss);
  const lost = 1 - start + absorbed + side + trapped * (1 - intake.diffuser);
  assert.ok(side > 0 && side < start * intake.breakout);
  assert.ok(delivered > 0 && Math.abs(delivered + lost - 1) < 1e-12);
  // Even the complete solar disc fits in the output hemisphere under
  // passive concentration (compare projected solid angle times area).
  const required = face * Math.sin((0.53 * Math.PI) / 360) ** 2;
  assert.ok(required < waterIndex ** 2 * outletArea);
});

test('every edge of the critical return clears the pool and the shoe at full depth', () => {
  for (const x of [-frontWidth / 2, frontWidth / 2]) {
    for (const z of [-bathZ - poolLength / 2, -bathZ + poolLength / 2]) {
      assert.ok(Math.hypot(x, z - opal.z) <= sourceRange + 1e-8);
      for (const h of [0.02, 0.15, 0.3, depth]) {
        const r = 2 * h * Math.tan(critical);
        assert.ok(r + opal.radius + southPaddle.width < Math.abs(x));
        assert.ok(r + opal.radius < Math.abs(z - opal.z));
      }
    }
  }
});

test('the approach stays dry, one press fills, a second drains and returning mid-stroke never toggles twice', () => {
  for (const hz of [18, 30, 60, 144]) {
    const tick = tideValve(),
      dt = 1 / hz;
    const { x, z } = drawStone;
    assert.ok(!onStone(0, z));
    assert.equal(tick(90, x, z, false).height, 0);
    assert.equal(tick(30, 0, z, true).height, 0);
    let flow = 0;
    for (const s of [1, -1]) {
      assert.equal(tick(0.1, 0, z, true).click, false);
      let h = s === 1 ? 0 : depth;
      for (let j = 0; j <= hz * (opal.fill + 1); j++) {
        const run = tick(dt, j === hz ? 0 : x, z, true);
        assert.equal(run.click, j === 0);
        assert.ok((run.height - h) * s >= 0);
        assert.ok(Math.abs(run.volume - returnArea * run.height) < 1e-10);
        const rate = (run.height - h) * hz;
        assert.ok(Math.abs(rate - flow) < 0.024 * dt);
        h = run.height;
        flow = rate;
      }
      assert.equal(h, s === 1 ? depth : 0);
    }
  }
});
test('a short step during an eclipse completes the cam stroke, restores sunlight and only then admits water', () => {
  for (const time of [0.1, 3, 11, changeover - 0.01, changeover, 37]) {
    const cam = homecoming(),
      valve = tideValve();
    const { x, z } = drawStone;
    const dt = 1 / 60;
    const stage = cam(time, true, true);
    assert.equal(stage.daylight, false);
    const delay = changeover + Math.max(0, changeover - time);
    let request = valve(0, x, z, true, stage.daylight),
      clicked = 0;
    assert.ok(request.click && request.demand);
    let opened = false,
      loud = 0;
    for (let i = 1; i <= 60 * (delay + opal.fill + 1); i++) {
      const state = cam(dt, true, true, false, request.demand);
      if (state.shutter) loud++;
      request = valve(dt, 0, z, true, state.daylight);
      if (request.click) clicked++;
      if (i * dt < delay - 1e-6) assert.ok(!state.daylight);
      if (!state.daylight) assert.equal(request.volume, 0);
      if (opened) assert.equal(state.close, 0);
      opened ||= state.daylight;
    }
    assert.ok(loud >= 1);
    assert.ok(opened);
    assert.equal(clicked, 0);
    assert.equal(request.height, depth);
    assert.ok(!request.demand);
    assert.equal(cam(0.02, true, true, true).manual, true);
  }
});
test('the two optical calculations see independent surfaces when both shoes are moving', () => {
  const map = waveAtlas();
  const a = wavemaker(sunBasin, map, 0),
    b = wavemaker(returnBasin, map, 1);
  const { data } = map.image;
  const half = data.length / 2;
  a.step(0.26, true);
  a.update();
  const first = data.slice(0, half);
  assert.ok(first.some((x) => x !== 0));
  assert.ok(!data.slice(half).some((x) => x !== 0));
  b.step(0.6, true);
  b.update();
  assert.deepEqual(data.slice(0, half), first);
  const second = data.slice(half);
  assert.ok(second.some((x) => x !== 0));
  a.step(0.3, false);
  a.update();
  assert.deepEqual(data.slice(half), second);
  assert.ok(a.peakSlope > 0.01 && b.peakSlope > 0.01);
});
test('the far shoe excites its own modes, and drainage clears the surface', () => {
  const w = wavemaker(returnBasin);
  let peak = 0;
  for (let i = 0; i < 100; i++) {
    const displacement = w.step(0.05, i < 36);
    assert.ok(Math.abs(w.mean * returnArea - southPaddle.width * southPaddle.length * displacement) < 1e-10);
    const n = w.sample(frontWidth / 2 - 0.75, opal.z + bathZ + poolLength / 2);
    peak = Math.max(peak, Math.abs(n.x));
    assert.ok(Math.abs(w.sample(0, 3).x) < 1e-9);
    assert.ok(Math.abs(w.sample(frontWidth, 3).x) < 1e-9);
  }
  assert.ok(peak > 0.02);
  w.step(0.2, false, 0.15);
  w.step(0.2, false, 0);
  assert.equal(w.active, false);
  assert.equal(w.mean, 0);
  assert.equal(w.sample(1, 2).length(), 0);
});

test('both shoes and the viewing stone remain approachable along their full banks', () => {
  build(new T.MeshBasicMaterial());
  for (const { x } of [paddle, southPaddle, drawStone]) {
    for (let i = 0; i <= 200; i++) {
      const z = x === paddle.x ? -i * 0.08 : i * 0.08;
      const blocked = obstacles.find(
        ([cx, cz, w, d]) => Math.abs(x - cx) < w + 0.32 && Math.abs(z - cz) < d + 0.32,
      );
      assert.equal(blocked, undefined, JSON.stringify([x, z, blocked]));
    }
  }
  assert.ok(Math.abs(bathX - poolWidth * 0.5 - 1.88) < 1e-12);
});
