import { vaults } from '../src/vault.ts';
import { visitor } from '../src/visitor.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { northGate, eastGate, blockedNorth, returnPools, thresholds, crosses } from '../src/route.ts';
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
import {
  relay,
  mask,
  phaseMatch,
  intercept,
  detector,
  pixel,
  axial,
  elevation,
  pairSource,
} from '../src/pairs.ts';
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
    [eastGate(), 21.1, -11, 15.29, -11],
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

test('BBO phase matching gives two intersections and two distinct vertical limits', () => {
  const { mismatch, probability } = phaseMatch();
  function root(f, a, b) {
    assert.ok(f(a) * f(b) < 0);
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (f(a) * f(m) > 0) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }
  const x = root((x) => mismatch(x, 0), 0, 0.1);
  close((Math.asin(x) * 180) / Math.PI, 3.116, 0.01);
  close(probability(x, 0), 1);
  close(probability(-x, 0), 1);
  const a = root((y) => mismatch(0, y), -0.15, 0),
    b = root((y) => mismatch(0, y), 0, 0.05);
  close((Math.asin(a) * 180) / Math.PI, -8.028, 0.01);
  close((Math.asin(b) * 180) / Math.PI, 1.258, 0.01);
  assert.ok(probability(0, 0) < 0.01);
  const lower = intercept(0, a);
  assert.ok(Math.abs(lower.y) < detector.radius);
  assert.ok(pixel(0, lower.y).y > 0.36);
});

test('sampled events arrive antipodally and on the tilted detector', () => {
  let seed = 5;
  const emit = pairSource(() => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const { mismatch } = phaseMatch();
  let resonant = 0;
  for (let i = 0; i < 2000; i++) {
    const { x, y } = emit();
    assert.ok(Math.hypot(x, y) <= detector.radius);
    const a = pixel(x, y),
      b = pixel(-x, -y);
    close(a.x + b.x, 0);
    close(a.y + b.y, 2 * detector.height);
    close(a.z + b.z, 2 * detector.z);
    close((a.y - detector.height) * Math.sin(elevation), (a.z - detector.z) * Math.cos(elevation));
    const scale = Math.hypot((axial * detector.angularGain) / Math.cos(elevation), x, y);
    if (Math.abs(mismatch(x / scale, y / scale)) < 0.00058) resonant++;
  }
  assert.ok(resonant > 1700);
});

test('blocking just the lower path suppresses its partner, with gaps tracking opposite sides', () => {
  const { person } = visitor(new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const prepare = mask(person);
  const at = (x, z) => {
    person.position.set(x, 0, z);
    return prepare();
  };
  assert.equal(at(0, -71)(0, -4.88), true);
  for (const s of [-1, 1]) {
    assert.equal(at(0, -79)(0, s * 4.88), false);
    assert.equal(at(0.73, -79)(-1.25 * s, 4.88 * s), false);
    assert.equal(at(0.73, -79)(1.25 * s, 4.88 * s), true);
    assert.equal(at(0.73, -79)(0, s * 4.88), true);
    assert.equal(at(0, -79)(1.9 * s, 0), true);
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
  assert.equal(land(610).x, eastWall);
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
        const theta = angle + da * divergence;
        const { at, distance, incoming, outgoing } = reflectAt(
          theta,
          phi + (dp * divergence) / Math.sin(theta),
        );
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

test('the real relay surface reflects both detector rims toward the approaching visitor', () => {
  const front = new T.Vector3(0, detector.launch, detector.sourceZ);
  const tilt = new T.Vector3(0, Math.sin(elevation), -Math.cos(elevation));
  const vertical = new T.Vector3(0, -tilt.z, tilt.y);
  const aim = new T.Vector3(0, 1.62, -73);
  const center = front.clone().addScaledVector(tilt, -relay.curvature);
  const { observatory } = vaults(new T.MeshBasicMaterial({ side: T.DoubleSide }));
  for (const edge of [4.85, -4.85]) {
    const target = pixel(0, edge);
    const point = new T.Vector3(target.x, target.y, target.z);
    const normal = tilt.clone();
    const surface = center.clone();
    for (let i = 0; i < 16; i++) {
      surface.copy(center).addScaledVector(normal, relay.curvature);
      normal.copy(point).sub(surface).normalize().add(aim.clone().sub(surface).normalize()).normalize();
    }
    assert.ok(Math.abs(surface.clone().sub(center).dot(vertical)) < relay.radius);
    const sight = surface.clone().sub(aim).normalize();
    const hit = new T.Raycaster(aim, sight, 0.001, 8).intersectObject(observatory)[0];
    assert.ok(hit && hit.point.distanceTo(surface) < 0.001);
    const outgoing = sight.reflect(hit.normal);
    const image = new T.Raycaster(hit.point, outgoing, 0.002, 25).intersectObject(observatory)[0];
    assert.ok(image && image.point.distanceTo(point) < 0.025);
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
