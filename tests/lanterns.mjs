import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { sourceX, sourceY, screenX, screenY, lampSamples, separation } from '../src/lanterns.ts';
import { build, obstacles, sidePanels } from '../src/hall.ts';
const { architecture } = build(new T.MeshBasicMaterial({ side: T.DoubleSide }));
const v = (...args) => new T.Vector3(...args);

test('the 96 source points reach the same centre through the physical barrels', () => {
  let inside = 0;
  for (let i = -1; i <= 1; i++)
    for (const p of lampSamples) {
      const from = v(sourceX, sourceY + p.y, i * separation + p.x);
      const goal = v(screenX, screenY, 0);
      const direction = goal.clone().sub(from).normalize();
      const [hit] = new T.Raycaster(from, direction, 0.0001, 8).intersectObject(architecture);
      assert.ok(hit && hit.point.distanceTo(goal) < 1e-4, 'unexpected hit at ' + hit?.point.toArray());
      const [source] = new T.Raycaster(
        from.clone().addScaledVector(direction, 0.5),
        direction.negate(),
        0,
        0.51,
      ).intersectObject(architecture);
      assert.ok(source && source.point.distanceTo(from) < 1e-4);
      inside++;
    }
  assert.equal(inside, 96);
});

test('both gaps between the lanterns lead directly to the shadow wall', () => {
  for (const z of [-separation / 2, separation / 2]) {
    let crossed = false;
    for (let x = 0; x > -14.5; x -= 0.04) {
      const panel = sidePanels[0];
      if (Math.abs(x - panel.x) <= panel.halfWidth && Math.abs(z - panel.z) <= panel.halfDepth)
        crossed = true;
      if (x < sourceX) assert.ok(crossed);
      assert.ok(
        !obstacles.some(([cx, cz, w, d]) => Math.abs(x - cx) < w + 0.32 && Math.abs(z - cz) < d + 0.32),
      );
    }
  }
});
