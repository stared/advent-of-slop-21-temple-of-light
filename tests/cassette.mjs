import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { structure } from '../src/court.ts';
import { court, well, tracks } from '../src/courtPlan.ts';
import { angleFor, splitPump, exposureClock, exposures, transmission } from '../src/coincidences.ts';
import { modes, pumpRadius } from '../src/pairs.ts';

const optics = structure(new T.MeshBasicMaterial({ side: T.DoubleSide }));
optics.updateMatrixWorld(true);
const V = T.Vector3;
function first(p, d, far = 5) {
  const ray = new T.Raycaster(p, d, 0.0001, far);
  return ray.intersectObject(optics)[0];
}

test('the full joint collection cone clears the press ring and falls inside the objective', () => {
  let outside = 0;
  for (const { q, signal, idler } of modes()) outside = Math.max(outside, q * signal, q * idler);
  assert.ok(outside <= 0.5);
  const a = new V(court.x, well.axis, court.z + well.crystal + 0.001);
  for (const sin of [outside, 0.5]) {
    const cos = Math.sqrt(1 - sin * sin);
    const r = ((well.objective - well.crystal) * sin) / cos;
    assert.ok(r < well.clear);
    for (let i = 0; i < 48; i++) {
      const phi = (i * Math.PI) / 24;
      const ray = new V(sin * Math.cos(phi), sin * Math.sin(phi), cos);
      const hit = first(a, ray);
      assert.ok(hit && Math.abs(hit.point.z - court.z - well.objective) < 1e-5, JSON.stringify(hit?.point));
    }
  }
});

test('both pump paths end on their own faces and clear the bores well outside the waist', () => {
  const centre = new V(court.x, well.axis, court.z + well.stop);
  const width = pumpRadius(well.exit - well.crystal);
  assert.ok(width > 0.001 && width < 0.002);
  assert.ok(Math.abs(pumpRadius(0) - 65e-6) < 1e-12);
  for (let i = 0; i < 24; i++) {
    const angle = (Math.PI * i) / 12;
    const dx = Math.cos(angle) * width * 3,
      dy = Math.sin(angle) * width * 3;
    const sample = centre.clone().add(new V(dx, dy, 0));
    const a = first(sample, new V(0, 0, -1));
    const b = first(sample, new V(0, 0, 1));
    const c = first(centre.clone().add(new V(0, dy, dx)), new V(1, 0, 0));
    assert.ok(Math.abs(a.point.z - court.z - well.exit) < 1e-5);
    assert.ok(Math.abs(b.point.z - court.z - well.crystal) < 1e-5);
    assert.ok(Math.abs(c.point.x - court.x - well.dump + 0.003) < 1e-5);
  }
});

test('the side trap receives precisely the power removed from the crystal arm', () => {
  for (const { occupation } of exposures) {
    const { forward, side } = splitPump(angleFor(occupation));
    assert.ok(Math.abs(forward + side - 1) < 1e-12);
    assert.ok(Math.abs(forward - transmission(occupation)) < 1e-12);
  }
});

test('the rotor can be interrupted without an exposure at the wrong power', () => {
  const tick = exposureClock();
  let prev = tick(3, 32, -7);
  for (let i = 0; i < 1200; i++) {
    const last = tracks.length - 1;
    const target = i < 450 ? Math.round(last * (1 + Math.sin(i / 15)) * 0.5) : last;
    const u = tick(1 / 120, 32, court.z - tracks[target] + 0.18);
    assert.ok(Math.abs(u.angle - prev.angle) < 0.05);
    if (u.id !== prev.id && u.id >= 0) assert.equal(u.angle, angleFor(u.occupation));
    prev = u;
  }
  assert.equal(prev.station, tracks.length - 1);
});

test('the clear walking surface spans the opening and all the optics stay below it', () => {
  const y = 1.62;
  for (let i = 0; i < 90; i++) {
    const r = well.radius * Math.sqrt((i + 0.5) / 90),
      phi = i * 2.4;
    const pos = new V(court.x + Math.cos(phi) * r, y, court.z + Math.sin(phi) * r);
    const hit = first(pos, new V(0, -1, 0));
    assert.ok(Math.abs(hit.point.y) < 0.005);
  }
});
