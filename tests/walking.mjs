import { housings } from '../src/colourPlan.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { blockedNorth, chamfer, entryZ, homePlate } from '../src/route.ts';
import { axisZ, fold } from '../src/crossing.ts';
import { walker, runSpeed, walkSpeed, stride } from '../src/motion.ts';

const room = (x, z, contact) => blockedNorth(x, z, 2.24, 2.24, 5.1, contact);
const advance = walker(room);
function follow(pos, direction, speed, seconds, steps) {
  const step = new Vector3(),
    velocity = new Vector3();
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    const start = pos.clone();
    stride(velocity, direction.clone().normalize().multiplyScalar(speed), dt, step);
    advance(pos, velocity, step);
    assert.ok(!room(pos.x, pos.z));
    assert.ok(velocity.length() <= speed + 1e-8);
    assert.ok(pos.distanceTo(start) <= speed * dt + 1e-7);
  }
  return velocity;
}
test('pushing into angled mirrors and the wet passage preserves motion along them', () => {
  const walls = [
    [0, entryZ - 1.1, -1, -1],
    [homePlate.x + 0.38 * homePlate.nx, homePlate.z + 0.38 * homePlate.nz, -homePlate.nx, -homePlate.nz],
    [chamfer.x - 0.38 * chamfer.dx, entryZ - chamfer.z + 0.38 * chamfer.dz, chamfer.dx, -chamfer.dz],
    [14, axisZ(14) + fold.aperture - 0.39, fold.slope, 1],
    [14, axisZ(14) - fold.aperture + 0.39, -fold.slope, -1],
  ];
  for (const [x, z, nx, nz] of walls)
    for (const speed of [walkSpeed, runSpeed]) {
      for (const sign of [-1, 1]) {
        const normal = new Vector3(nx, 0, nz).normalize();
        const tangent = new Vector3(-nz * sign, 0, nx * sign).normalize();
        const target = normal.clone().multiplyScalar(0.8).addScaledVector(tangent, 0.6);
        const positions = [];
        for (const count of [48, 72, 96, 144]) {
          const start = new Vector3(x, 0, z).addScaledVector(normal, -0.001);
          assert.ok(!room(start.x, start.z));
          const p = start.clone();
          const final = follow(p, target, speed, 0.4, count);
          const travel = p.clone().sub(start);
          assert.ok(Math.abs(travel.dot(normal) - 0.001) < 0.00001);
          const time = 0.4 + Math.expm1(-11 * 0.4) / 11;
          assert.ok(Math.abs(travel.dot(tangent) - 0.6 * speed * time) < 0.00001);
          assert.ok(Math.abs(final.dot(normal)) < 1e-6);
          positions.push(p);
        }
        for (const p of positions) assert.ok(p.distanceTo(positions[0]) < 1e-6);
      }
    }
});

test('the round wall and focus plinth let a running visitor brush past', () => {
  const atCourt = new Vector3(32, 0, 15.4);
  follow(atCourt, new Vector3(1, 0, 1), runSpeed, 1, 120);
  assert.ok(atCourt.x > 34 && atCourt.z < 15.2);
  assert.ok(Math.abs(Math.hypot(atCourt.x - 32, atCourt.z - 4) - 11.4) < 1e-6);
  const atGlobe = new Vector3(-28, 0, -63.859);
  follow(atGlobe, new Vector3(1, 0, -1), runSpeed, 1, 120);
  assert.ok(atGlobe.x > -26 && atGlobe.z < -65);
});
test('a square jamb stops only the inward component, even at a run', () => {
  for (const n of [120, 192, 240]) {
    const p = new Vector3(1.81, 0, -23);
    const v = follow(p, new Vector3(1, 0, 1), runSpeed, 0.6, n);
    assert.ok(Math.abs(p.x - 1.82) < 0.00001);
    assert.equal(v.x, 0);
    assert.ok(v.z > 2.7 && p.z > -21.7);
  }
});

test('walking diagonally into the corner of a projector slides into the open aisle', () => {
  const { high, low } = housings[1];
  for (const sign of [-1, 1])
    for (const forward of [-1, 1]) {
      const x = sign > 0 ? high.x : low.x;
      const z = forward > 0 ? low.z : high.z;
      for (const speed of [runSpeed, walkSpeed]) {
        const p = new Vector3(x + sign * 0.175, 0, z - forward * 0.405);
        const direction = new Vector3(sign * 0.09, 0, forward);
        const v = follow(p, direction, speed, 1.35 / speed, Math.ceil((1.35 * 120) / speed));
        assert.ok(forward * (p.z - z) > 0.3);
        assert.ok(sign * (p.x - x) > 0.32);
        assert.ok(forward * v.z > speed * 0.85);
      }
    }
});
