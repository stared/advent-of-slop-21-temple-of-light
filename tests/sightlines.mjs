import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { vaults } from '../src/vault.ts';
import { cloister } from '../src/return.ts';
import { reflector } from '../src/reflector.ts';
import {
  reflectAt,
  emitter,
  receiver,
  drum,
  globeRadius,
  lampRadius,
  apertureCount,
} from '../src/ellipse.ts';
import { roof, exitSine, eastWall } from '../src/grating.ts';
import { directions } from '../src/sun.ts';
import { lens, orbit, pointOnRay, absorber } from '../src/scan.ts';
import { imageRadius } from '../src/pairs.ts';
import { structure } from '../src/court.ts';
import { ground, court } from '../src/courtPlan.ts';

// Run against the same triangles that are sent to WebGL. This catches
// edge trim, wall faces and housings intruding into an otherwise valid path.
const mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
const gallery = vaults(mat);
const east = cloister(mat);
const west = reflector({}, new T.Group());
west.group.updateMatrixWorld(true);
const V = T.Vector3;
function first(mesh, start, dir, near = 0.0001, far = 100) {
  const ray = new T.Raycaster(start, dir.clone().normalize(), near, far);
  return ray.intersectObject(mesh)[0];
}

test('the sweep clears the header and reaches the absorber', () => {
  for (let t = 0; t < 65; t += 2.25) {
    const curve = orbit(t);
    for (let j = 0; j < 20; j++) {
      const uv = curve(j / 20, new T.Vector2());
      const screen = pointOnRay(uv, absorber);
      const hit = first(gallery.rain, lens, screen.clone().sub(lens));
      assert.ok(hit && hit.point.distanceTo(screen) < 0.003, `blocked at ${t}s, sample ${j}`);
    }
  }
});

const chamber = structure(mat);
test('the ceiling pupil and the entire projection are visible from the rim', () => {
  const { x, z, bed, height } = court;
  const source = new V(x, bed + height, z);
  for (const eye of [new V(32, 1.62, -7.2), new V(24, 1.62, -5.8), new V(41, 1.62, 10)]) {
    const lens = first(chamber, eye, source.clone().sub(eye));
    assert.ok(lens && lens.point.distanceTo(source) < 0.002);
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      const end = new V(x + imageRadius * Math.cos(a), bed, z + imageRadius * Math.sin(a));
      for (const origin of [source, eye]) {
        const hit = first(chamber, origin, end.clone().sub(origin));
        assert.ok(hit && hit.point.distanceTo(end) < 0.002, JSON.stringify([origin, end, hit?.point]));
      }
    }
  }
});

test('the walking surface follows the actual stone around the whole bowl', () => {
  for (let i = 0; i < 130; i++) {
    const a = 2.4 * i,
      r = (11.5 * i) / 130;
    const x = 32 + r * Math.cos(a),
      z = 4 + r * Math.sin(a);
    const hit = first(chamber, new V(x, 3, z), new V(0, -1, 0));
    assert.ok(hit && Math.abs(hit.point.y - ground(x, z)) < 0.018);
  }
});

test('the entire solar disc clears the reveals on the sky side of the slit', () => {
  for (const s of [-1, 1])
    for (const r of [-1, 1]) {
      const corner = new V(
        roof.x + s * (roof.width / 2 - 0.0001),
        roof.y,
        roof.z + r * (roof.length / 2 - 0.0001),
      );
      for (const d of directions) {
        assert.equal(first(east.structure, corner, new V(d.x, 1, d.y)), undefined);
      }
    }
});

test('the trim clears both orders, including the red rays at grazing incidence', () => {
  for (const dx of [-0.429, 0, 0.429])
    for (const dz of [-6.99, 0, 6.99])
      for (const nm of [0, 380, 450, 530, 600, 650, 740]) {
        const pos = new V(roof.x + dx, roof.y, roof.z + dz);
        const u = exitSine(nm);
        const direction = new V(u, -Math.sqrt(1 - u * u), 0);
        const hit = first(east.structure, pos, direction);
        const floor = first(east.floor, pos, direction);
        const closest = (floor?.distance ?? Infinity) < (hit?.distance ?? Infinity) ? floor : hit;
        assert.ok(
          closest && (Math.abs(closest.point.y) < 0.003 || Math.abs(closest.point.x - eastWall) < 0.003),
          `roof occluded at ${dx}, ${dz}, ${nm} nm`,
        );
      }
});

test('the interpolated silver surface and the globe clear the mounting hardware', () => {
  for (let t = 0; t < 19; t += 1.75)
    for (let i = 0; i < apertureCount; i++) {
      const { angle, phi } = drum(t, i);
      const { at, incoming, outgoing } = reflectAt(angle, phi);
      const hit = first(west.group, emitter, incoming, lampRadius + 0.005);
      assert.ok(hit && hit.point.distanceTo(at) < 0.004);
      const ret = first(west.group, at, outgoing, 0.006);
      assert.ok(ret && Math.abs(ret.point.distanceTo(receiver) - globeRadius) < 0.003);
    }
});

test('the baffle hides the pump from the approach and admits an overhead inspection', () => {
  const target = new V(court.x + 0.56, 13.16, court.z);
  function visible(x, z) {
    const eye = new V(x, ground(x, z) + 1.62, z);
    const hit = first(chamber, eye, target.clone().sub(eye));
    return hit && hit.point.distanceTo(target) < 0.001;
  }
  assert.ok(!visible(32, -7.5));
  assert.ok(visible(32, 4));
});
