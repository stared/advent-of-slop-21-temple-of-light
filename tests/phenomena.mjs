import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  northGate,
  eastGate,
  blockedNorth,
  returnPools,
  thresholds,
  crosses,
  atJetTread,
} from '../src/route.ts';
import {
  rainFlux,
  orbit,
  lens,
  sheet,
  pointOnRay,
  absorber,
  head,
  flight,
  gravity,
  speed,
} from '../src/scan.ts';
import {
  stream,
  span,
  arches,
  internalPath,
  critical,
  launchHeight,
  cutDuration,
  filled,
  transmitted,
  schedule,
} from '../src/jet.ts';
import { land, exitSine, roof, low, high, spectralIntegral, incidence, eastWall } from '../src/grating.ts';
import { directions } from '../src/sun.ts';
import {
  apertureCount,
  major,
  minor,
  emitter,
  receiver,
  centre,
  normal,
  range,
  spread,
  reflectAt,
  drum,
  divergence,
} from '../src/ellipse.ts';

function close(a, b, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`);
}

test('either side of the water curtain leads around a complete, reversible loop', () => {
  function check(path) {
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [xx, zz] = path[i];
      for (let j = 0; j <= 500; j++) {
        const a = x + ((xx - x) * j) / 500,
          b = z + ((zz - z) * j) / 500;
        assert.equal(blockedNorth(a, b, 2.24, 2.24), false, `blocked at ${a}, ${b}`);
      }
    }
  }
  for (const s of [-1, 1]) {
    const x = 8.8 * s;
    const loop = [
      [0, -16],
      [0, -28.5],
      [x, -28.5],
      [x, -51.6],
      [0, -51.6],
      [0, -79],
      [0, -78],
      [32, -78],
      [32, -44],
      [50, -44],
      [17, -44],
      [32, -44],
      [32, -11],
      [32, -6],
      [32, 4],
      [32, -6],
      [24, -6],
      [24, -11],
      [13.2, -11],
    ];
    check(loop);
    check(loop.reverse());
  }
  for (const [x, z] of [
    [0, -37.5],
    [4.1, -57],
    [-4.1, -57],
    [7, -19.2],
    [11, -81],
    [39, -73],
    [18, -16],
    [20, -14],
    [0, -86.5],
    ...returnPools,
  ]) {
    assert.ok(blockedNorth(x, z, 2.24, 2.24), `leak at ${x},${z}`);
  }
});

test('both thresholds latch once and keep the opening clear on the walk back', () => {
  for (const [advance, x, z, dx, dz] of [
    [northGate(), 0, -15.15, 0, -19.33],
    [eastGate(), 24, -9.1, 15.29, -11],
  ]) {
    assert.ok(blockedNorth(dx, dz, 0, 0));
    let starts = 0,
      stops = 0,
      gap = 0;
    for (let i = 0; i < 800; i++) {
      const next = advance(1 / 120, i === 1 ? x : 0, i === 1 ? z : 0);
      assert.ok(next.gap >= gap);
      gap = next.gap;
      starts += +next.release;
      stops += +next.settle;
    }
    assert.equal(starts, 1);
    assert.equal(stops, 1);
    assert.equal(advance(0.1, x, z).release, false);
    assert.equal(blockedNorth(dx, dz, gap, gap), false);
  }
});

test('the falling sheet, spray and impact clocks agree at every height', () => {
  for (let i = 0; i <= 200; i++) {
    const y = (head * i) / 200,
      t = flight(y);
    close(head - speed * t - (gravity * t * t) / 2, y);
  }
  assert.ok(flight(0) > 1.4 && flight(0) < 1.5);
});

test('each traced point reaches the curtain and absorber on the same ray above head height', () => {
  const uv = new T.Vector2();
  for (let i = 0; i < 400; i++) {
    const time = i * 0.25;
    const curve = orbit(time);
    if (time >= 4.8) close(curve(0, new T.Vector2()).distanceTo(curve(1, uv)), 0);
    for (let j = 0; j <= 240; j++) {
      curve(j / 240, uv);
      const wet = pointOnRay(uv, sheet.z);
      const dry = pointOnRay(uv, absorber);
      close(wet.x, uv.x);
      close(wet.y, uv.y + sheet.y);
      assert.ok(wet.y < head && Math.abs(wet.x) < 5.3);
      assert.ok(dry.y > 2.12 && dry.y < 14.6 && Math.abs(dry.x) < 6.44);
      close(wet.sub(lens).cross(dry.sub(lens)).length(), 0);
    }
  }
});

test('all nine jets conserve volume, land at their receivers, and clear the walkway', () => {
  for (const { rise } of arches) {
    const { section, duration } = stream(rise);
    const start = section(0);
    for (let j = 0; j <= 100; j++) {
      const u = j / 100,
        t = u * duration;
      const { center, speed, radius } = section(u);
      close(center.x, start.center.x + start.speed * start.tangent.x * t);
      close(center.y, launchHeight + start.speed * start.tangent.y * t - (gravity * t * t) / 2);
      close(speed * radius * radius, start.speed * start.radius * start.radius);
      if (Math.abs(center.x) < 2.15) assert.ok(center.y - radius > 2.3);
    }
    close(section(1).center.x, span / 2);
  }
});

test('each bounce stays in the jet, is specular and exceeds the critical angle', () => {
  close((critical * 180) / Math.PI, 48.6066, 0.002);
  for (const { rise, angle } of arches) {
    const path = internalPath(rise, angle);
    const { section } = stream(rise);
    assert.equal(path.at(-1).u, 1);
    assert.ok(path.at(-1).p.distanceTo(section(1).center) <= section(1).radius);
    for (let i = 1; i < path.length; i++) {
      const { p, u, incidence, normal } = path[i],
        prev = path[i - 1];
      assert.ok(u > prev.u);
      const ray = p.clone().sub(prev.p).normalize();
      if (i + 1 < path.length) {
        assert.ok(incidence > critical);
        const here = section(u);
        close(p.distanceTo(here.center), here.radius);
        const out = path[i + 1].p.clone().sub(p).normalize();
        close(
          ray
            .clone()
            .addScaledVector(normal, -2 * ray.dot(normal))
            .distanceTo(out),
          0,
        );
      }
      // Intersect the actual line with intermediate cross-sections.
      for (let j = 1; j < 10; j++) {
        const { center, radius, normal } = section(prev.u + ((u - prev.u) * j) / 10);
        const offset = p.clone().sub(center).cross(ray) / normal.cross(ray);
        assert.ok(Math.abs(offset) <= radius + 1e-8);
      }
    }
  }
});

test('the full solar disc only admits two transmitted orders in the visible interval', () => {
  for (const d of directions) {
    const sine = d.x / Math.hypot(d.x, 1, d.y);
    for (const lambda of [low, high]) {
      for (const m of [-1, 0, 1, 2]) {
        assert.equal(Math.abs(exitSine(lambda, m, sine)) < 1, m === 0 || m === 1);
      }
    }
  }
});

test('dispersion is continuous from the walkable limestone up the east wall', () => {
  close(land(550, 0).x, 18.36);
  let prev = 0;
  for (let nm = low; nm <= high; nm++) {
    const { x, y } = land(nm);
    assert.ok(y >= 0 && y < roof.y && x <= eastWall);
    assert.ok(x + y > prev);
    prev = x + y;
    const dx = x - roof.x;
    close(roof.period * (incidence + dx / Math.hypot(dx, roof.y - y)), nm);
  }
  assert.equal(land(540).y, 0);
  assert.equal(land(610).y, 0);
  assert.equal(land(640).x, eastWall);
  const table = spectralIntegral();
  assert.ok(table.every(Number.isFinite));
  for (let i = 0; i < 3; i++) close(table[table.length - 4 + i], 1, 1e-6);
  for (const [nm, primary] of [
    [455, 2],
    [535, 1],
    [630, 0],
  ]) {
    const colour = [0, 1, 2].map((c) => table[(nm - low + 3) * 4 + c] - table[(nm - low - 3) * 4 + c]);
    assert.equal(colour.indexOf(Math.max(...colour)), primary);
  }
});

test('rays throughout the drum sweep hit the silver face and reunite after exactly 25 metres', () => {
  let shortest = Infinity,
    longest = 0;
  for (let i = 0; i < apertureCount; i++)
    for (let frame = 0; frame < 180; frame++) {
      const { angle, phi } = drum(frame * 0.1, i);
      for (const [da, dp] of [
        [0, 0],
        [2, 0],
        [0, 2],
        [-2, 0],
        [0, -2],
      ]) {
        const { at, distance, incoming, outgoing } = reflectAt(angle, phi, da * divergence, dp * divergence);
        const q = at.clone().sub(centre);
        assert.ok(Math.abs(Math.asin(q.z / major)) < range);
        assert.ok(Math.abs(Math.atan2(q.x, q.y)) < spread);
        close((q.x * q.x + q.y * q.y) / minor ** 2 + (q.z * q.z) / major ** 2, 1);
        close(at.distanceTo(emitter) + at.distanceTo(receiver), 25);
        close(
          at
            .clone()
            .addScaledVector(outgoing, 25 - distance)
            .distanceTo(receiver),
          0,
        );
        close(incoming.dot(normal(at)), -outgoing.dot(normal(at)));
        shortest = Math.min(shortest, distance);
        longest = Math.max(longest, distance);
      }
    }
  assert.ok(longest - shortest > 14);
});

test('the side aisle reaches both foci, with room to pass behind either globe', () => {
  for (let i = 0; i <= 500; i++) {
    const u = i / 500;
    assert.ok(!blockedNorth(-8 - 27 * u, -57, 2.24));
    assert.ok(!blockedNorth(-26.5, -68 + 22 * u, 2.24));
    assert.ok(!blockedNorth(-28, -68 + 1.9 * u, 2.24));
  }
  for (const p of [emitter, receiver]) assert.ok(blockedNorth(p.x, p.z, 2.24));
});

test('adjacent aisles cannot trigger another room behind a wall', () => {
  assert.ok(!crosses(0, -48, thresholds.jets));
  assert.ok(!crosses(6.7, -47.6, thresholds.jets));
  assert.ok(!crosses(-8.8, -63, thresholds.counter));
  assert.ok(!crosses(-24, -56, thresholds.mirror));
  for (const panel of Object.values(thresholds)) {
    const [x, z] = panel;
    assert.ok(crosses(x, z, panel));
    assert.ok(!blockedNorth(x, z, 2.24, 2.24));
  }
});

test('each cut travels with the jet, which stays dark until the path refills', () => {
  for (const [i, { delay, duration, cut }] of schedule.entries()) {
    assert.equal(filled(delay + duration - 0.001, i, duration), false);
    assert.ok(filled(delay + duration + 0.001, i, duration));
    assert.equal(transmitted(delay + duration, i), 0);
    assert.ok(transmitted(delay + duration + 3, i) > 0.99);
    for (let u = 0; u <= 1.001; u += 0.05) {
      const time = cut + duration * u;
      assert.ok(filled(time - 0.01, i, duration * u));
      assert.ok(!filled(time + 0.1, i, duration * u));
      assert.ok(filled(time + cutDuration + 0.01, i, duration * u));
      assert.equal(transmitted(time, i), 0);
      assert.equal(transmitted(time + cutDuration, i), 0);
    }
  }
  for (let t = 18; t < 100; t += 0.011) {
    const dark = schedule.filter((_, i) => transmitted(t, i) < 1);
    assert.ok(dark.length <= 1);
  }
});

test('the sound of each part of the falling sheet starts after flight and propagation', () => {
  let varied = false;
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.5;
    const lag = flight(0) + Math.hypot(x, 1.54, 12) / 343;
    for (let t = 0; t < lag; t += 0.01) assert.equal(rainFlux(x, t - lag), 0);
    for (let t = lag + 1.3; t < 60; t += 0.02) {
      const density = rainFlux(x, t - lag);
      assert.ok(density >= 0 && density <= 1);
      if (density < 0.45) varied = true;
    }
  }
  assert.ok(varied);
});

test('each walkable approach to the jets crosses a working tread in either direction', () => {
  for (const [z, centres] of [
    [-48.35, [-8.8, 8.8]],
    [-65.7, [0]],
  ]) {
    for (const centre of centres)
      for (let dx = -2; dx <= 2; dx += 0.01) {
        const x = centre + dx;
        const approach = z < -60 ? z : -49.5;
        if (!blockedNorth(x, approach, 2.24, 2.24)) assert.ok(atJetTread(x, z));
        assert.ok(!atJetTread(x, z - 2) && !atJetTread(x, z + 2));
      }
  }
});
