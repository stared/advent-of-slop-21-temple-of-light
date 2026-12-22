import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { footfall, visitor } from '../src/visitor.ts';
import { walkSpeed, runSpeed } from '../src/motion.ts';

const actor = visitor(new T.MeshBasicMaterial());
test('strides keep knees connected and boots clear of the pavement through walking and running', () => {
  const move = new T.Vector3(),
    low = new T.Box3(),
    connection = new T.Vector3(0, -0.43, 0);
  for (const speed of [0, 0.5, 1.3, 1.55, 2.4, 3.2, 3.95]) {
    const stride = T.MathUtils.lerp(1.55, 2.58, T.MathUtils.smoothstep(speed, walkSpeed, runSpeed));
    for (let i = 0; i < 120; i++) {
      actor.place(-0.31, 0, move.set(0, 0, -speed), (2 * Math.PI * i) / 120, stride);
      actor.person.updateMatrixWorld(true);
      for (const { thigh, shin, shoe } of actor.limbs) {
        assert.ok(Math.abs(thigh.scale.y - 1) < 1e-8);
        assert.ok(Math.abs(shin.scale.y - 1) < 1e-8);
        assert.ok(connection.clone().applyMatrix4(thigh.matrix).distanceTo(shin.position) < 1e-8);
        assert.ok(connection.clone().applyMatrix4(shin.matrix).distanceTo(shoe.position) < 1e-8);
        assert.ok(low.setFromObject(shoe, true).min.y >= 0);
      }
    }
  }
});
test('planted feet have zero ground speed and lift smoothly into the return arc', () => {
  for (const [run, stride] of [
    [0, 1.55],
    [1, 2.58],
  ]) {
    const foot = (t) => footfall(t, stride, run);
    const { support } = foot(0);
    for (let i = 0; i <= 100; i++) {
      const t = (support * i) / 100;
      assert.ok(Math.abs(foot(t).along + stride * t - foot(0).along) < 1e-9);
      assert.ok(foot(t).lift < 1e-9);
    }
    const dt = 1e-7;
    for (const t of [support, 1]) {
      const derivative = (foot((t + dt) % 1).along - foot(t - dt).along) / (2 * dt);
      assert.ok(Math.abs(derivative + stride) < 1e-5);
    }
  }
});
