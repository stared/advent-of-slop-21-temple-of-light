import { test } from 'node:test';
import { walkSpeed } from '../src/motion.ts';
import assert from 'node:assert/strict';
import * as T from 'three';
import { structure } from '../src/court.ts';
import { court, well, tracks } from '../src/courtPlan.ts';
import { aisle, gapFromAisle, strip, halfAisle } from '../src/courtFloor.ts';
import { exposureClock, exposures, idlerOpen } from '../src/coincidences.ts';
import { exitPupil, pupilSamples, conjugate, relay } from '../src/relayOptics.ts';
import { imageRadius } from '../src/pairs.ts';
import { dry } from '../src/transport.ts';
import { homePlate } from '../src/route.ts';

const V = T.Vector3;
const origin = new V(court.x, 0, court.z);
const optics = structure(new T.MeshBasicMaterial({ side: T.DoubleSide }));
function hit(p, d, far = 20) {
  const ray = new T.Raycaster(p.clone().add(origin), d, 0.00001, far);
  return ray.intersectObject(optics)[0];
}
function close(a, b, t = 1e-8) {
  assert.ok(Math.abs(a - b) < t, a + ' vs ' + b);
}
function aim(angle, r = imageRadius) {
  return new V(r * Math.cos(angle), court.height, r * Math.sin(angle));
}
test('from each side the whole shifted field fits behind the exit pupil and clears the glass bezel and ceiling returns', () => {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const target = aim((i * Math.PI) / 8);
      const dir = target.clone().sub(exitPupil(s)).setY(0).normalize();
      for (const size of [-1, 1]) {
        const source = exitPupil(s).addScaledVector(dir, relay.pupil * size);
        const { lower, upper, air, glass, film, target: landed } = conjugate(source, target);
        assert.ok(film.length() < 0.127);
        for (const site of [upper, lower]) assert.ok(Math.hypot(site.x, site.z) < well.radius - 0.045);
        close(
          air
            .clone()
            .cross(new V(0, 1, 0))
            .length(),
          glass
            .clone()
            .cross(new V(0, 1, 0))
            .length() * relay.glass,
        );
        close(lower.y, -well.glass);
        close(upper.y, 0);
        close(landed.distanceTo(target), 0);
        const obstruction = hit(source, air, lower.distanceTo(source) - 0.00001);
        assert.equal(obstruction, undefined);
        const ceiling = hit(upper, air);
        close(ceiling.point.distanceTo(target.clone().add(origin)), 0, 0.0001);
      }
    }
  }
});
test('all sampled launch paths through the walk glass have the same focus at every intervening height', () => {
  for (const sign of [-1, 1])
    for (const disk of pupilSamples) {
      const source = exitPupil(sign, disk);
      for (const angle of [0, 1, 2, 3, 4, 5]) {
        const target = aim(angle);
        const { upper, air } = conjugate(source, target);
        for (const h of [0, 0.003, 0.55, 1.39, 1.92, 5, 11]) {
          const site = upper.clone().addScaledVector(air, h / air.y);
          close(conjugate(source, site).target.distanceTo(target), 0);
        }
      }
    }
});
test('projection falloff agrees with measured angular solid angle, Fresnel throughput and air length', () => {
  // Measure projected solid angle directly as an area on the unit
  // disk. This reference does not use either analytic derivative.
  for (const s of [-1, 1])
    for (const h of [0, 0.24, 1.39, court.height]) {
      const source = exitPupil(s);
      for (const q of [
        [0, 0],
        [0.2, -0.21],
        [-0.51, 0.24],
        [0.42, 0.09],
      ]) {
        const site = source.clone().addScaledVector(new V(q[0], 1, q[1]), h - source.y);
        const { transmitted, air, upper, lower, gain } = conjugate(source, site);
        const eps = 1e-6;
        const diff = (axis) =>
          conjugate(source, site.clone().addScaledVector(axis, eps))
            .air.sub(conjugate(source, site.clone().addScaledVector(axis, -eps)).air)
            .divideScalar(2 * eps);
        const area = Math.abs(diff(new V(1, 0, 0)).cross(diff(new V(0, 0, 1))).y);
        close(
          gain,
          transmitted * area * Math.exp(-dry * (source.distanceTo(lower) + site.distanceTo(upper))),
          gain * 2e-8,
        );
        if (q[0] === 0) {
          close(transmitted, (1 - ((relay.glass - 1) / (relay.glass + 1)) ** 2) ** 2);
          close(air.y, 1);
        }
      }
    }
});
test('occluding one objective can dim its image without touching the other arm', () => {
  for (const s of [-1, 1]) {
    let penumbra = false;
    const foot = new T.Sphere(exitPupil(s).setY(0.09), 0.088);
    const coverage = (side, target) =>
      pupilSamples.filter((offset) => {
        const { upper, air } = conjugate(exitPupil(side, offset), target);
        return new T.Ray(upper, air).intersectsSphere(foot);
      }).length;
    for (let i = 0; i < 64; i++) {
      const at = aim((i * Math.PI) / 32);
      assert.equal(coverage(-s, at), 0);
      const covered = coverage(s, at);
      if (covered > 0 && covered < pupilSamples.length) penumbra = true;
    }
    assert.ok(penumbra);
  }
  assert.deepEqual(
    exposures.map((s) => idlerOpen(s.occupation)),
    [false, false, true, true],
  );
  assert.equal(idlerOpen(0), false);
});
function local(u, v) {
  return [u * aisle.x + v * aisle.z, u * aisle.z - v * aisle.x];
}
test('the pressure selector and the breaks in the physical steps agree on both sides of the diameter', () => {
  for (const side of [-1, 1])
    for (const k of [-1, 1])
      for (const [i, outer] of tracks.entries()) {
        const inner = tracks[i + 1] ?? well.radius;
        const r = (outer + inner) * 0.5;
        for (const offset of [-0.023, 0.023]) {
          const v = k * (halfAisle(r) + offset);
          const [x, z] = local(side * Math.sqrt(r * r - v * v), v);
          close(gapFromAisle(x, z), offset);
          const h = hit(new V(x, 1, z), new V(0, -1, 0));
          const tag = h.object.geometry.attributes.finish.getW(h.face.a);
          assert.equal(tag, offset < 0 ? strip : 20 + i);
          const frame = exposureClock()(4, x + court.x, z + court.z);
          assert.equal(frame.contact, offset < 0 ? -1 : i);
        }
      }
});
test('a visitor from the mirror can reach both pupils without triggering a single exposure change', () => {
  const tick = exposureClock();
  for (let i = 0; i < 600; i++) {
    const r = i / 600;
    const frame = tick(
      1 / 60,
      T.MathUtils.lerp(homePlate.axisX, court.x, r),
      T.MathUtils.lerp(homePlate.axisZ, court.z, r),
    );
    assert.equal(frame.station, -1);
    assert.equal(frame.contact, -1);
    if (i > 300) assert.equal(frame.light, 1);
  }
  for (const s of [-1, 1]) {
    const p = exitPupil(s);
    const f = tick(3, court.x + p.x, court.z + p.z);
    assert.equal(f.id, -1);
    assert.equal(f.release, true);
    assert.equal(f.light, 1);
  }
});
test('a held setting survives leaving its pressure plate via the fixed paving and resets on the outside', () => {
  for (const [i, outer] of tracks.entries()) {
    const tick = exposureClock();
    const r = outer - 0.21;
    const walk = (x, z) => tick(1 / 60, court.x + x, court.z + z);
    tick(3, 32, -9);
    tick(2, 32, 4 - r);
    for (let j = 0; j <= 120; j++) {
      const a = (j / 120) * Math.atan2(aisle.x, aisle.z);
      assert.equal(walk(-r * Math.sin(a), -r * Math.cos(a)).station, i);
    }
    for (let j = 0; j <= 250; j++) {
      const frame = walk(...local(-r * (1 - j / 250), 0));
      assert.equal(frame.contact, -1);
      assert.equal(frame.station, i);
    }
    const [x, z] = local(10, 0);
    const outside = tick(4, court.x + x, court.z + z);
    assert.equal(outside.station, -1);
    assert.equal(outside.light, 1);
  }
});

test('ordinary walking leaves time at each exposure and a full weight transfer before the glass', () => {
  assert.equal(exposures.length, tracks.length);
  for (const fps of [20, 30, 60, 144]) {
    const tick = exposureClock();
    const bright = Array(tracks.length + 1).fill(0);
    const frames = new Set();
    for (let i = 0; i < 11 * fps; i++) {
      const z = Math.min(court.z, -11 + (i / fps) * walkSpeed);
      const frame = tick(1 / fps, court.x, z);
      if (frame.light > 0.95) {
        bright[1 + frame.station] += 1 / fps;
        frames.add(frame.station);
      }
    }
    assert.deepEqual([...frames], [-1, ...tracks.keys()]);
    assert.ok(bright[0] > 1.91);
    for (const duration of bright) assert.ok(duration > 0.58);
    assert.ok(bright.at(-1) > 2);
  }
});
test('the maximum valve radiance is representable in half precision even for a direct pupil view', () => {
  const effective = court.height - relay.exit - well.glass + well.glass / relay.glass;
  // The valve response maps x to x/(1+.034x).
  const peak = (relay.illumination * effective ** 2) / (0.034 * relay.pupil ** 2);
  assert.ok(peak < 65504);
});
