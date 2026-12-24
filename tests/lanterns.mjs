import { arcLength } from '../src/fibre.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  sourceX,
  sourceY,
  screenX,
  screenY,
  separation,
  theatrePoint as v,
  inlets,
  inletZ,
  stops,
  outputs,
  incident,
  delivery,
  colourRuns,
  colourCable,
  cableSpan,
  survival,
  stands,
  housings,
  screen,
  radius,
} from '../src/colourPlan.ts';
import { lampSamples } from '../src/lanterns.ts';
import { cloister } from '../src/return.ts';
import { blockedReturn } from '../src/route.ts';
import { roof } from '../src/grating.ts';
const { structure: architecture } = cloister(new T.MeshBasicMaterial({ side: T.DoubleSide }));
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
    for (let x = 6; x > screenX + 0.4; x -= 0.04) {
      const eye = v(x, 1.62, z);
      assert.equal(blockedReturn(eye.x, eye.z, 0), false);
    }
  }
  for (const p of [...stands, screen]) assert.ok(blockedReturn(p.x, p.z, 0));
});

test('each pickup is walkable, illuminated across its full diameter and has a view to the plaster', () => {
  for (const x of inlets) {
    for (const dx of [-radius, 0, radius]) {
      const target = new T.Vector3(x + dx, 0, inletZ);
      for (const side of [-0.499, 0.499]) {
        const source = new T.Vector3(roof.x + side * roof.width, roof.y - 0.001, inletZ);
        const dir = target.clone().sub(source);
        const path = new T.Raycaster(source, dir.clone().normalize(), 0, dir.length() - 0.001);
        assert.equal(path.intersectObject(architecture).length, 0);
      }
    }
    const observer = new T.Vector3(x - (x - roof.x) / roof.y, 1.62, inletZ);
    assert.ok(!blockedReturn(x, inletZ, 0) && !blockedReturn(observer.x, observer.z, 0));
    const [hit] = new T.Raycaster(observer, screen.clone().sub(observer).normalize()).intersectObject(
      architecture,
    );
    assert.ok(hit && hit.point.distanceTo(screen) < 0.001, 'screen obscured at ' + x);
  }
});

test('the three attenuated bands mix to neutral, and each interruption removes a different primary', () => {
  const white = outputs.reduce((a, b) => a.add(b), new T.Vector3());
  assert.ok(Math.max(...white.toArray()) - Math.min(...white.toArray()) < 1e-6);
  for (const [i, band] of outputs.entries()) {
    assert.ok(stops[i] > 0 && stops[i] <= delivery);
    assert.ok(incident[i].clone().multiplyScalar(stops[i]).distanceTo(band) < 1e-8);
    const remainder = white.clone().sub(band).toArray();
    const missing = remainder.splice(2 - i, 1)[0];
    assert.ok(missing < 0.13 * Math.min(...remainder));
  }
});

test('the soft stop distributes the transmitted power across the plaster without spilling past the frame', async () => {
  const { field, fieldArea } = await import('../src/colourPlan.ts');
  const range = sourceX - screenX;
  assert.ok(range * field.outer + field.pupil / Math.SQRT2 < 1.37);
  const bins = 1024,
    step = (field.outer * range) / bins;
  let sum = 0;
  for (let i = 0; i < bins; i++) {
    const r = (i + 0.5) * step;
    const profile = 1 - T.MathUtils.smoothstep(r / range, field.inner, field.outer);
    sum += (2 * Math.PI * r * step * profile) / (range * range * fieldArea);
  }
  assert.ok(Math.abs(sum - 1) < 1e-6);
});

test('the finite square pupil bounds every illuminated air parcel along the throw', async () => {
  const { field } = await import('../src/colourPlan.ts');
  for (const z of [-separation, 0, separation]) {
    const aim = new T.Vector2(-z, screenY - sourceY).divideScalar(sourceX - screenX);
    for (const pupil of lampSamples)
      for (let k = 0; k < 32; k++) {
        const d = 0.09 + ((sourceX - screenX - 0.09) * k) / 31;
        const a = 2.39996323 * k;
        const point = new T.Vector2(Math.cos(a), Math.sin(a))
          .multiplyScalar(field.outer * d)
          .add(pupil)
          .addScaledVector(aim, d);
        const halfWidth = field.pupil / 2 + field.outer * d;
        const residual = point.addScaledVector(aim, -d);
        assert.ok(Math.max(Math.abs(residual.x), Math.abs(residual.y)) < halfWidth);
      }
  }
});

test('reciprocal-depth quadrature resolves both directions and the transverse limit', () => {
  for (const [a, b] of [
    [0.09, 6.7],
    [6.7, 0.09],
    [3, 3],
    [2, 2.00001],
  ]) {
    let previous = 0;
    for (let i = 0; i < 32; i++) {
      const u = (i + 0.5) / 32;
      const t = (u * a) / (b * (1 - u) + a * u);
      const d = a + (b - a) * t;
      const derivative = (a * b) / (b * (1 - u) + a * u) ** 2;
      assert.ok(t > previous && t < 1);
      previous = t;
      assert.ok(Math.abs(derivative / (d * d) - 1 / (a * b)) < 1e-12);
    }
  }
});

test('collected sunlight pays for the side glow and attenuation all the way to each pupil', () => {
  const { loss, scatter, depth } = colourCable;
  assert.ok(scatter > 0 && scatter < loss);
  for (const [i, p] of stands.entries()) {
    const injected = stops[i] / survival[i];
    assert.ok(injected > 0 && injected <= delivery + 1e-12);
    const escaped = (injected * (1 - survival[i]) * scatter) / loss;
    const absorbed = injected * (1 - survival[i]) * (1 - scatter / loss);
    assert.ok(Math.abs(injected - escaped - absorbed - stops[i]) < 1e-12);
    assert.ok(Math.abs(colourRuns[i] - depth - sourceY - arcLength(cableSpan, p.x - inlets[i])) < 1e-10);
  }
});
test('partial arc lengths of the amber and colour bundles agree with direct integration to a millimetre', () => {
  const curves = [[4.9, 0], [4.9, 1.3], [4.9, 2.4], ...stands.map((p, i) => [cableSpan, p.x - inlets[i]])];
  for (const [span, dx] of curves) {
    for (let i = 0; i < 17; i++) {
      const t = i / 16;
      let expected = 0;
      for (let j = 0; j < 4096; j++) {
        const u = t + ((1 - t) * (j + 0.5)) / 4096;
        expected += ((1 - t) * Math.hypot(span, 6 * dx * u * (1 - u))) / 4096;
      }
      assert.ok(Math.abs(arcLength(span, dx, t) - expected) < 0.001);
    }
  }
});

test('walking bounds enclose the actual tilted rims, collars and feet', () => {
  const counts = [0, 0, 0];
  const point = new T.Vector3();
  architecture.updateMatrixWorld(true);
  architecture.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (point.y < 0.01 || point.y > 1.8) continue;
      for (const [k, p] of stands.entries()) {
        if (Math.hypot(point.x - p.x, point.z - p.z) > 0.57) continue;
        const { low, high } = housings[k];
        assert.ok(
          point.x > low.x - 0.00001 &&
            point.x < high.x + 0.00001 &&
            point.z > low.z - 0.00001 &&
            point.z < high.z + 0.00001,
          JSON.stringify({ k, point, low, high }),
        );
        counts[k]++;
      }
    }
  });
  assert.ok(counts.every((n) => n > 300));
});
test('both aisles admit a half metre range of lateral positions in either direction', () => {
  for (const sign of [-1, 1])
    for (const direction of [-1, 1]) {
      for (let j = -5; j <= 5; j++) {
        const centre = v(sourceX, 1.62, sign * (separation / 2 + j * 0.05));
        for (let i = -100; i <= 100; i++) {
          const z = centre.z + direction * 0.02 * i;
          assert.ok(!blockedReturn(centre.x, z, 0));
        }
      }
    }
});
