import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { propagation, soundRoutes } from '../src/acousticPath.ts';
import { fold, axisZ } from '../src/crossing.ts';
import { sheet } from '../src/scan.ts';

const v = (x, z, y = 1.62) => new Vector3(x, y, z);
const drops = v(0, sheet.z, 0.08),
  bell = v(3.45, -57, 0.51);
function hear(ear, from = drops, lift = 5, gap = 2.2) {
  const paths = soundRoutes(ear, lift, gap);
  const position = new Vector3();
  const path = propagation(from, ear, from === drops ? paths.rain : paths.jet, position);
  assert.ok(path.length + 1e-8 >= ear.distanceTo(from));
  assert.ok(Math.abs(position.distanceTo(ear) - path.length) < 1e-6);
  return { ...path, gain: paths.gain * path.transmission, position };
}

test('rain takes the direct path when both ends are in the vault', () => {
  const ear = v(-8, -37);
  const p = hear(ear);
  assert.equal(p.gain, 1);
  assert.equal(p.cutoff, 18000);
  assert.ok(p.position.equals(drops));
  assert.equal(p.length, drops.distanceTo(ear));
});

test('both shutters close the acoustic path to the water', () => {
  const side = v(19, axisZ(19));
  const front = v(1, -16);
  for (const from of [bell, drops]) {
    assert.equal(hear(side, from, 0).gain, 0);
    assert.ok(hear(side, from, 1).gain > 0 && hear(side, from, 1).gain < hear(side, from).gain);
    assert.equal(hear(front, from, 5, 0).gain, 0);
    assert.ok(hear(front, from).gain > 0);
    assert.equal(hear(v(0, 0), from).gain, 0);
    assert.equal(hear(v(32, 2), from).gain, 0);
  }
  assert.ok(hear(v(fold.west - 0.3, axisZ(fold.west)), drops, 0).gain > 0);
});

test('a direct line through the slant opening keeps its arrival time', () => {
  const ear = v(18, axisZ(18));
  const from = v(0, axisZ(0), 0.1);
  const paths = soundRoutes(ear, 5, 0);
  const apparent = new Vector3();
  const a = propagation(from, ear, paths.rain, apparent);
  assert.ok(apparent.distanceTo(from) < 1e-5);
  assert.ok(Math.abs(a.length - from.distanceTo(ear)) < 1e-6);
});

test('sound in the ellipsoid comes through the passage, with extra loss around the corner', () => {
  const direct = hear(v(-24, -57), bell);
  assert.equal(direct.gain, 1);
  const ear = v(-25, -47);
  for (const from of [drops, bell]) {
    const p = hear(ear, from);
    const at = ear.clone().lerp(p.position, (-17 - ear.x) / (p.position.x - ear.x));
    assert.ok(Math.abs(at.z + 57) <= 2.201);
    assert.ok(p.gain > 0 && p.gain < 0.5);
    assert.ok(p.cutoff < 2500);
  }
});

test('no change in arrival time or direction crossing the middle of either aisle', () => {
  for (const x of [-8.7, 8.7])
    for (const from of [drops, bell]) {
      let prev = hear(v(x, -48.98), from);
      for (let i = 1; i <= 104; i++) {
        const p = hear(v(x, -48.98 - i * 0.01), from);
        assert.ok(Math.abs(p.length - prev.length) < 0.0101);
        assert.ok(p.position.distanceTo(prev.position) < 0.21);
        prev = p;
      }
    }
});
