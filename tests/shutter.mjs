import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { build } from '../src/hall.ts';
import { well, closedEdge } from '../src/oculus.ts';
import { sunlight, screenAngle, pivot } from '../src/eclipse.ts';
import { directions, tilt } from '../src/sun.ts';
import { bathX, poolWidth, coping } from '../src/wake.ts';

const room = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
const V = T.Vector3;
function set(edge) {
  room.setSlide(edge);
  room.architecture.updateMatrixWorld(true);
}
function trace(x, z, l, near, far, object = room.architecture) {
  const top = new V(well.x + x, well.y, well.z + z);
  const upward = new V(l.x, 1, l.y);
  const factor = upward.length();
  const origin = top.clone().addScaledVector(upward, -near);
  return new T.Raycaster(origin, upward.normalize(), 0, (near + far) * factor).intersectObject(object)[0];
}

test('the flare and the open carriage clear the entire solar limb at the rim', () => {
  set(-closedEdge);
  for (let i = 0; i < 96; i++) {
    const a = (2 * Math.PI * i) / 96;
    const x = (well.radius - 0.002) * Math.cos(a),
      z = (well.radius - 0.002) * Math.sin(a);
    for (const l of [directions[i % 32], sunlight[(i * 7) % 32]]) {
      const below = trace(x, z, l, 1, -0.0001);
      const above = trace(x, z, l, -0.0001, well.rise - 0.001);
      assert.ok(!below && !above, 'clip at ' + (below ?? above)?.point.toArray());
    }
    const stop = trace(
      (well.radius + 0.003) * Math.cos(a),
      (well.radius + 0.003) * Math.sin(a),
      directions[i % 32],
      1,
      0.01,
    );
    assert.ok(stop);
  }
});

test('a ray is admitted precisely when it clears both corners of the moving shoe', () => {
  for (const z of [closedEdge, -2.61, -1.2, -0.25, 0, 1.8, 2.4, -closedEdge]) {
    set(z);
    for (const l of sunlight)
      for (const d of [-0.01, -0.0001, 0.0001, 0.01]) {
        const q =
          Math.abs(z) > well.radius
            ? Math.sign(z) * (well.radius - 0.03)
            : z + Math.min(l.y * well.lip, l.y * (well.lip + well.thickness)) + d;
        const x = 0.8 * Math.cos(l.y * 400) * Math.sqrt(well.radius ** 2 - q ** 2);
        const blocked = trace(x, q, l, 0.42, -0.001, room.slide);
        const expected = q - Math.min(l.y * well.lip, l.y * (well.lip + well.thickness)) >= z;
        assert.equal(!!blocked, expected);
      }
  }
});

test('the finite Sun softens the moving frontier over bare stone before it can touch the mirror', () => {
  function fraction(z, edge) {
    return (
      sunlight.filter(
        (l) => z + well.y * l.y - Math.min(l.y * well.lip, l.y * (well.lip + well.thickness)) < edge,
      ).length / 32
    );
  }
  const front = -well.mirror;
  assert.equal(fraction(front, front - 0.1), 0);
  assert.ok(fraction(front, front) > 0 && fraction(front, front) < 1);
  assert.equal(fraction(front, front + 0.1), 1);
});

test('the first sheet and the projection ground both face the chief ray after a half turn', () => {
  set(-closedEdge);
  const chief = new V(-tilt, 1, 0).normalize();
  for (const turn of [0, 1]) {
    const facing = new V(turn ? -1 : 1, 0, 0).applyAxisAngle(new V(0, 0, 1), screenAngle(turn));
    assert.ok(facing.distanceTo(chief.clone().negate()) < 1e-10);
  }
  for (let i = 0; i < 96; i++) {
    const angle = (Math.PI * i) / 48,
      l = sunlight[i % 32];
    const from = new V(well.mirror * Math.cos(angle), 0.0001, well.z + well.mirror * Math.sin(angle));
    const ray = new V(-l.x, 1, -l.y).normalize();
    const stop = new T.Raycaster(from, ray).intersectObject(room.architecture)[0];
    assert.equal(stop.object === room.screen, true, 'stray return at ' + stop.point.toArray());
    assert.ok(stop.point.distanceTo(pivot) < 1.36);
  }
});

test('the east coping shades the path and the west coping shades the water', () => {
  set(-closedEdge);
  const edge = bathX - poolWidth / 2;
  for (const l of sunlight) {
    for (const x of [edge - coping.width, -edge]) {
      for (const d of [-0.001, 0.001]) {
        const from = new V(x - coping.top * l.x + d, 0, well.z);
        const ray = new T.Raycaster(from, new V(l.x, 1, l.y).normalize(), 0, 0.5);
        assert.equal(ray.intersectObject(room.architecture).length > 0, d > 0);
      }
    }
  }
});

test('the physical diaphragm clips the same polygon used in the irradiance integral', () => {
  const origin = new V(well.x, well.y - 0.12, well.z);
  for (const close of [0, 0.03, 0.21, 0.6, 0.999, 1]) {
    room.setStop(close, 0);
    room.architecture.updateMatrixWorld(true);
    for (let i = 0; i < 317; i++) {
      const r = well.radius * Math.sqrt((i + 0.5) / 317);
      const phi = i * 2.39996323;
      const at = origin.clone().add(new V(Math.cos(phi) * r, 0, Math.sin(phi) * r));
      const apothem = r * Math.cos(phi - (Math.round((phi * 6) / Math.PI) * Math.PI) / 6);
      const hit = new T.Raycaster(at, new V(0, 1, 0), 0, 0.2).intersectObject(room.diaphragm).length;
      assert.equal(hit > 0, apothem > well.radius * (1 - close));
    }
  }
  room.setStop(1, 1);
  assert.ok(room.plate.visible && !room.diaphragm.visible);
  room.setStop(0, 0);
});
