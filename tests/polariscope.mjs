import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { low, high, observer } from '../src/grating.ts';
import { solarSurface } from '../src/eclipse.ts';
import { coping, frontBathX, frontWidth, bathZ, poolLength } from '../src/wake.ts';
import {
  panelRelay,
  film,
  foilDisc,
  foilDelay,
  loadStep,
  panelX,
  frontExtent,
  backExtent,
  sheetSpacing,
  retardance,
  intervals,
  spacing,
} from '../src/polariscope.ts';
import { reflectedRegion, floorRows, mirrorCamera } from '../src/mirror.ts';
import { bend, foldNormal, facePoint } from '../src/crossing.ts';
import { build, obstacles } from '../src/hall.ts';
import { blockedNorth } from '../src/route.ts';

test('colour of a retarder between crossed sheets matches direct spectral integration', () => {
  const table = retardance();
  for (const sample of [0, 53, 129, 185, 288, 432, 764, 1158, intervals]) {
    const wavelengthSum = new T.Vector3(),
      white = new T.Vector3();
    for (let n = low + 0.5; n < high; n++) {
      const colour = observer(n).multiplyScalar(1 / (n ** 5 * Math.expm1(2492 / n)));
      white.add(colour);
      wavelengthSum.addScaledVector(colour, Math.sin((Math.PI * sample * spacing) / n) ** 2);
    }
    const result = new T.Vector3().fromArray(table, sample * 4);
    assert.ok(result.distanceTo(wavelengthSum.divide(white)) < 0.000003);
  }
  assert.equal(table[0], 0);
  assert.ok(new T.Vector3().fromArray(table, intervals * 4).distanceTo(new T.Vector3(0.5, 0.5, 0.5)) < 0.06);
});
test('the analyzer film suppresses green reflection at normal incidence', () => {
  const design = 4 * film.index * film.thickness;
  assert.equal(design, 552);
  const r = (film.index ** 2 - film.glass) / (film.index ** 2 + film.glass);
  assert.ok(r ** 2 < 0.014);
  assert.ok(r ** 2 < 0.34 * ((1 - film.glass) / (1 + film.glass)) ** 2);
});
test('spectral sum of multiple film reflections matches direct Airy reflectance', () => {
  const table = retardance();
  for (const c of [0, 0.025, 0.5, 0.75, 1]) {
    const n = film.index,
      w = film.glass,
      g = Math.sqrt(w * w - 1 + c * c),
      f = Math.sqrt(n * n - 1 + c * c);
    for (const [a, b] of [
      [(c - f) / (c + f), (f - g) / (f + g)],
      [(c - f / n ** 2) / (c + f / n ** 2), (f / n ** 2 - g / w ** 2) / (f / n ** 2 + g / w ** 2)],
    ]) {
      for (const path of [0, 57, 195, 334]) {
        const power = new T.Vector3(1, 1, 1);
        for (let j = 1; j <= 5; j++) {
          const harmonic = new T.Vector3()
            .fromArray(table, 4 * path * j)
            .multiplyScalar(-2)
            .addScalar(1);
          power.addScaledVector(harmonic, 2 * (-a * b) ** j);
        }
        power.multiplyScalar((-(1 - a * a) * (1 - b * b)) / (1 - a * a * b * b)).addScalar(1);
        const exact = new T.Vector3(),
          white = new T.Vector3();
        for (let n = low + 0.5; n < high; n++) {
          const colour = observer(n).multiplyScalar(1 / (n ** 5 * Math.expm1(2492 / n)));
          const term = 2 * a * b * Math.cos((2 * Math.PI * path * spacing) / n);
          white.add(colour);
          exact.addScaledVector(colour, (a * a + b * b + term) / (1 + a * a * b * b + term));
        }
        assert.ok(power.distanceTo(exact.divide(white)) < 0.000002);
      }
    }
  }
});

const { architecture } = build(new T.MeshBasicMaterial());
test('the diffuser is seen through both sheets or behind the deep frame from both banks', () => {
  const ray = new T.Raycaster();
  let clear = 0,
    screened = 0;
  for (const sign of [-1, 1])
    for (const [x, z] of [
      [-4.8, 7.5],
      [1.5, 7.5],
      [1, 12],
      [0, 10],
    ]) {
      const from = new T.Vector3(x, 1.62, sign * z);
      for (const edge of [4.1, 4.7, 4.85, 4.96, 5.08, 5.2, 5.32, 5.35]) {
        const target = new T.Vector3(13.18, 2.52, sign * edge);
        const at = (plane) =>
          Math.abs(from.z + ((target.z - from.z) * (plane - from.x)) / (target.x - from.x));
        if (at(panelX) < frontExtent && at(panelX + sheetSpacing) < backExtent) {
          clear++;
          continue;
        }
        ray.set(from, target.clone().sub(from).normalize());
        ray.near = (panelX - 0.08 - x) / ray.ray.direction.x;
        ray.far = from.distanceTo(target) - 0.002;
        const hit = ray.intersectObject(architecture, true)[0];
        assert.ok(hit && hit.point.x > panelX - 0.08, JSON.stringify([from, target, hit?.point]));
        screened++;
      }
    }
  assert.ok(clear > 0 && screened > 0);
});
test('both entrances of the polariscope give walking clearance past the clamps', () => {
  assert.equal(loadStep, Math.PI / 4);
  for (let z = -6.45; z <= 6.45; z += 0.025) {
    const x = panelX + 0.57;
    assert.ok(x < panelX + sheetSpacing);
    assert.ok(!blockedNorth(x, z, 0));
    assert.ok(
      !obstacles.some(([cx, cz, w, d]) => Math.abs(x - cx) < w + 0.32 && Math.abs(z - cz) < d + 0.32),
    );
  }
});
test('the tilted mirror and analyzer preserve parallax and clip everything behind the silvering', () => {
  const eye = new T.PerspectiveCamera(71, 16 / 9, 0.12, 150),
    copy = eye.clone();
  for (const [center, normal, point] of [
    [new T.Vector3(panelX, 0, 0), new T.Vector3(-1, 0, 0), new T.Vector3(panelX, 2.52, 2.2)],
    [bend, foldNormal, facePoint(0.48, 0.69)],
  ]) {
    eye.position
      .copy(point)
      .addScaledVector(normal, 4)
      .add(new T.Vector3(0.2, 0.24, 1.53));
    eye.lookAt(center);
    eye.updateMatrixWorld();
    assert.ok(mirrorCamera(eye, copy, center, normal));
    const a = point.clone().project(eye),
      b = point.clone().project(copy);
    assert.ok(Math.abs(a.x + b.x) < 1e-8 && Math.abs(a.y - b.y) < 1e-8);
    assert.ok(point.clone().addScaledVector(normal, -0.02).project(copy).z < -1);
    assert.ok(point.clone().addScaledVector(normal, 0.02).project(copy).z > -1);
  }
});

test('two perpendicular reflections preserve the projected view when either surface comes first', () => {
  const centre = new T.Vector3(24.8, 2, -11.8);
  const plate = new T.Vector3(-1, 0, 1).normalize();
  const floor = new T.Vector3(0, 1, 0),
    origin = new T.Vector3();
  for (const pitch of [-0.9, -0.42, -0.19, -0.03, 0.15])
    for (const offset of [-0.33, 0.16, 0.53]) {
      const eye = new T.PerspectiveCamera(71, 16 / 9, 0.12, 150);
      eye.position.set(24, 1.62, -8);
      eye.rotation.set(pitch, offset, 0, 'YXZ');
      eye.updateMatrixWorld();
      const first = eye.clone(),
        second = eye.clone(),
        virtual = eye.clone();
      for (const [a, b, whereA, whereB, result] of [
        [plate, floor, centre, origin, first],
        [floor, plate, origin, centre, second],
      ]) {
        assert.ok(mirrorCamera(eye, virtual, whereA, a));
        virtual.updateProjectionMatrix();
        assert.ok(mirrorCamera(virtual, result, whereB, b));
      }
      assert.ok(first.position.distanceTo(second.position) < 1e-8);
      for (const point of [new T.Vector3(15, 1, -11), new T.Vector3(0, 5, -7)]) {
        const virtualPoint = point.clone().sub(centre).reflect(plate).add(centre).reflect(floor);
        const screen = virtualPoint.project(eye);
        for (const img of [first, second]) {
          const projected = point.clone().project(img);
          assert.ok(Math.hypot(projected.x - screen.x, projected.y - screen.y) < 1e-8);
        }
      }
    }
});

test('two retarders retain the correlation of their spectral fringes', () => {
  const table = retardance();
  function fringe(path) {
    const j = Math.floor(path / spacing);
    return new T.Vector3()
      .fromArray(table, 4 * j)
      .lerp(new T.Vector3().fromArray(table, 4 * j + 4), path / spacing - j);
  }
  for (const a of [0, foilDelay, 313, 596, 828, 1362, 2089, 3324]) {
    for (const b of [foilDelay * 0.93, foilDelay, foilDelay * 1.12]) {
      const product = fringe(a)
        .add(fringe(b))
        .multiplyScalar(0.5)
        .addScaledVector(fringe(a + b).add(fringe(Math.abs(a - b))), -0.25);
      const integral = new T.Vector3(),
        white = new T.Vector3();
      for (let n = low + 0.5; n < high; n++) {
        const colour = observer(n).multiplyScalar(1 / (n ** 5 * Math.expm1(2492 / n)));
        white.add(colour);
        integral.addScaledVector(colour, (Math.sin((Math.PI * a) / n) * Math.sin((Math.PI * b) / n)) ** 2);
      }
      assert.ok(integral.divide(white).distanceTo(product) < 0.0001);
    }
  }
});

test('from the central walk the entire polarized crescent clears the coping and the ring', () => {
  const edge = coping.top + 0.006;
  // Extend the line from each virtual eye to the analyzer to intersect
  // both the water and the clear half-wave plate behind the analyzer.
  for (const x of [-1, -0.5, 0, 0.3]) {
    for (const z of [4.5, 5.3, 6]) {
      assert.ok(Math.abs(x) < frontBathX - frontWidth / 2 - 0.32 - coping.width);
      for (let i = -40; i <= 40; i++)
        for (let j = -40; j <= 40; j++) {
          const u = i / 40,
            v = j / 40;
          if (!solarSurface(u, v)) continue;
          const y = foilDisc.y + foilDisc.radius * u;
          const across = foilDisc.z + foilDisc.radius * v;
          for (const h of [-edge, edge]) {
            const fraction = (h + 1.62) / (y + 1.62);
            assert.ok(Math.abs(x + (panelX - x) * fraction - frontBathX) < frontWidth / 2);
            assert.ok(Math.abs(z + (across - z) * fraction + bathZ) < poolLength / 2);
          }
          const t = (12.78 - x) / (panelX - x);
          assert.ok(Math.hypot((y + 1.62) * t - 1.62 - 2.9, (across - z) * t + z - 3.6) < 1.63);
        }
    }
  }
});

test('the floor reflection includes every visible ray and its widest filter footprint', () => {
  const v = new T.Vector3();
  for (const [w, h, fov] of [
    [1920, 1080, 71],
    [414, 896, 110],
    [1200, 630, 71],
  ]) {
    const camera = new T.PerspectiveCamera(fov, w / h, 0.12, 150);
    for (const offset of [0, 0.24]) {
      camera.setViewOffset(w, h, 0, offset * h, w, h);
      for (const roll of [0, 0.02, -0.31])
        for (let a = -15; a <= 15; a++) {
          camera.rotation.set(a / 10, 0.9, roll, 'YXZ');
          camera.updateMatrixWorld();
          const rows = floorRows(camera, h);
          assert.ok(rows >= 0 && rows <= h);
          for (let y = 0.5; y < h; y += 2)
            for (const x of [-1, 1]) {
              v.set(x, (2 * y) / h - 1, 0).unproject(camera);
              if (v.y < 0) assert.ok(rows >= Math.min(h, Math.ceil(y + 0.066 * h + 96)));
            }
          if (!offset && !roll && a === 0) assert.ok(rows < 0.75 * h);
          if (!offset && !roll && a === 15) assert.equal(rows, 0);
        }
    }
  }
});

test('secondary floor reads stay in the rendered region at mismatched plate and floor resolutions', () => {
  const eye = new T.PerspectiveCamera(71, 16 / 9, 0.12, 150);
  const plate = new T.WebGLRenderTarget(1533, 861),
    floor = new T.WebGLRenderTarget(1119, 627);
  for (const [x, y, w, h] of [
    [0, 0, 180, 411],
    [728, 120, 560, 317],
    [1229, 325, 304, 512],
    [0, 810, 100, 51],
  ]) {
    plate.scissor.set(x, y, w, h);
    for (const angle of [-0.65, -0.2, 0, 0.4, 1.42]) {
      eye.rotation.x = angle;
      eye.updateMatrixWorld();
      const top = 0.5 + 0.5 * eye.projectionMatrix.elements[5] * Math.tan(-angle);
      const drawn = reflectedRegion(eye, plate, floor, false);
      for (const u of [x, x + w])
        for (let row = y; row < y + h; row += 4) {
          if (row >= top * plate.height) continue;
          assert.ok(drawn);
          const point = new T.Vector2(
            (1 - u / plate.width) * floor.width,
            (row / plate.height) * floor.height,
          );
          const s = floor.scissor;
          for (const [axis, n, low, len] of [
            ['x', floor.width, s.x, s.z],
            ['y', floor.height, s.y, s.w],
          ]) {
            const pad = 0.07 * n + 24;
            assert.ok(Math.max(0, point[axis] - pad) >= low - 1e-8);
            assert.ok(Math.min(n, point[axis] + pad) <= low + len + 1e-8);
          }
        }
      if (reflectedRegion(eye, plate, floor, true))
        assert.deepEqual(floor.scissor.toArray(), [0, 0, floor.width, floorRows(eye, floor.height)]);
    }
  }
});

test('visiting the analyzer first leaves the full return interval after the channel fills', () => {
  const tick = panelRelay();
  assert.ok(!tick(90, false, false).on);
  assert.ok(tick(0.1, true, false).click);
  assert.ok(!tick(0.1, true, false).click);
  assert.ok(tick(40, false, false).on);
  assert.ok(tick(23.9, false, true).on);
  assert.ok(!tick(0.2, false, true).on);
  assert.ok(tick(0.1, true, true).click);
});
