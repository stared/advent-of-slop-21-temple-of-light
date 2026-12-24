import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { westStone } from '../src/westStone.ts';
import { obscura, castAt, adaptationAt, hallMouth, domeMouth } from '../src/westPlan.ts';
import { rainSequence, flight } from '../src/scan.ts';
import { callProjector, supplyRain, blockedNorth, thresholds, inMirrorRoom } from '../src/route.ts';
import { build, obstacles } from '../src/hall.ts';
import { reflector } from '../src/reflector.ts';
import { well } from '../src/oculus.ts';
import {
  pivot,
  screenAngle,
  solarSurface,
  heliographRay,
  homecoming,
  plateAt,
  changeover,
} from '../src/eclipse.ts';
import { soundRoutes, propagation } from '../src/acousticPath.ts';

const V = T.Vector3;
const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
const { mesh, floorAt } = westStone(material);
const { hall, setSlide, screen } = build(material);
setSlide(well.radius + well.runout);
hall.updateMatrixWorld(true);
const jetState = { value: Array.from({ length: 9 }, () => new T.Vector4(0, 0, 0, 0)) };
const dome = reflector({}, new T.Group(), jetState);
dome.group.updateMatrixWorld(true);
const path = [
  [-10.6, -13],
  [-21.6, -13],
  [-21.6, -21.7],
  [-17, -21.7],
  [-5, -21.7],
  [-17, -21.7],
  [-17, -33.2],
  [-28, -33.2],
  [-28, -45],
  [-21, -45],
  [-21, -57],
  [-10, -57],
];
function check(a, b) {
  const [x, z] = a,
    [X, Z] = b;
  const length = Math.hypot(X - x, Z - z);
  for (let i = 0; i < length * 100; i++) {
    const u = i / (length * 100);
    const px = x + (X - x) * u,
      pz = z + (Z - z) * u;
    assert.ok(
      !blockedNorth(px, pz, 0) &&
        !obstacles.some(([cx, cz, w, d]) => Math.abs(px - cx) < w + 0.32 && Math.abs(pz - cz) < d + 0.32),
      [px, pz].join(','),
    );
  }
  for (const height of [0.09, 1.62, 1.88]) {
    const p = new V(x, height, z),
      d = new V(X - x, 0, Z - z).normalize();
    const ray = new T.Raycaster(p, d, 0.0001, length);
    const hit = ray.intersectObjects([mesh, hall, dome.group])[0];
    assert.ok(!hit, JSON.stringify(hit?.point));
  }
}
test('in both directions each leg is clear of collision volumes, thresholds and masonry', () => {
  for (let i = 1; i < path.length; i++) {
    check(path[i - 1], path[i]);
    check(path[i], path[i - 1]);
  }
  for (const x of [-29.2, -28, -26.8]) {
    check([x, -41], [x, -43]);
    assert.ok(inMirrorRoom(x, -42.01));
    assert.ok(!inMirrorRoom(x, -41.99));
  }
  for (const z of [-14.2, -11.8]) check([-15.9, z], [-14, z]);
  for (const [x, z] of [
    [-15, -11.6],
    [-15, -14.5],
    [-29.5, -42],
    [-26.5, -42],
    [-11, -19.24],
    [-11, -25.25],
    [-19.8, -18],
    [-18.5, -33 + 2],
  ]) {
    assert.ok(blockedNorth(x, z, 2.2), [x, z].join(','));
  }
});

const roof = new V(well.x, well.y, well.z),
  floor = new V(0, 0, well.z);
test('the ceiling reaches the visitor, the floor is overhead, all three images land on plaster', () => {
  const { aperture: h } = obscura;
  assert.ok(Math.abs(castAt(roof).y - 1.62) < 0.25);
  assert.ok(castAt(floor).y > 9);
  for (const point of [floor, roof, pivot]) {
    const spot = castAt(point);
    assert.ok(spot.x > -15.4 && spot.x < obscura.east && spot.y > 0 && spot.y < obscura.height);
    const u = point.clone().sub(h).normalize();
    assert.ok(u.dot(spot.clone().sub(h).normalize()) < -0.99999999);
    for (const s of [-1, 0, 1])
      for (const t of [-1, 0, 1]) {
        const tap = h.clone().add(new V(s * 0.011, t * 0.011, 0));
        const d = point.clone().sub(tap).normalize();
        const receiver = castAt(point, obscura.north, tap);
        const ray = new T.Raycaster(tap, d, 0.001, 0.8);
        assert.equal(ray.intersectObjects([mesh, hall]).length, 0);
        ray.ray.direction.negate();
        ray.far = 30;
        const at = ray.intersectObject(mesh)[0];
        assert.ok(at && receiver.distanceTo(at.point) < 0.00001);
      }
  }
});

test('the pupil has finite geometric blur and the stone blocks light outside the field stops', () => {
  const a = obscura.aperture;
  const delta = new V(obscura.radius, 0, 0);
  const x = castAt(roof, obscura.north, a.clone().add(delta));
  const y = castAt(roof, obscura.north, a.clone().sub(delta));
  const enlargement = 1 + (a.z - obscura.north) / (roof.z - a.z);
  assert.ok(Math.abs(x.distanceTo(y) - 2 * obscura.radius * enlargement) < 1e-10);
  for (const direction of [new V(-1, 0, 1), new V(0, 1.3, 1), new V(2.1, 0, 1)]) {
    const ray = new T.Raycaster(a, direction.normalize(), 0.001, 0.4);
    assert.ok(ray.intersectObjects([mesh, hall]).length > 0);
  }
});

test('the two mouths cannot shine directly on the receiving wall', () => {
  for (const x of [-14.5, -10, -6, -3])
    for (const y of [0.6, 4, 10])
      for (const gate of [domeMouth, hallMouth]) {
        const start = new V(gate.x, 1.62, gate.z);
        const spot = new V(x, y, obscura.north);
        const ray = new T.Raycaster(
          start,
          spot.clone().sub(start).normalize(),
          0.001,
          start.distanceTo(spot) - 0.01,
        );
        assert.ok(ray.intersectObject(mesh).length);
      }
  const chamber = floorAt(-10, -21.5, new V());
  assert.ok(chamber.z > 0.1 && chamber.x > 0 && chamber.x < 1e-5 && chamber.y > 0 && chamber.y < 1e-6);
  for (const [x, z] of path) {
    const e = floorAt(x, z, new V());
    assert.ok(e.toArray().every((n) => n >= 0 && n <= 1));
  }
});

test('views out of a bend share the radiance scale of the adjoining hall', () => {
  for (const [x, z] of [
    [-10, -13],
    [-23, -16.5],
    [-28, -34],
    [-28, -44],
    [0, -21],
  ])
    assert.equal(adaptationAt(x, z).scale, 0);
  assert.equal(adaptationAt(-10, -21.5).scale, 14);
});

test('the first tread admits one beam only once water carries it to the lamp', () => {
  const [, , , port] = jetState.value;
  const [x, z] = thresholds.supply;
  dome.advance(15, x, z);
  dome.prepare();
  assert.equal(dome.received.value, 0);
  for (const v of jetState.value) v.w = 1;
  dome.prepare();
  const first = dome.received.value;
  assert.ok(first > 0);
  port.w = 0;
  dome.prepare();
  assert.equal(dome.received.value, 0);
  port.w = 1;
  dome.advance(22, thresholds.southMirror[0], thresholds.southMirror[1]);
  dome.prepare();
  assert.ok(dome.received.value > first * 8);
});

test('water reaches the darkroom around both elbows and fades before the entrance', () => {
  const jet = new V(3.45, 0.51, -57);
  const at = new V(-10, 1.62, -22),
    direction = new V();
  const routes = soundRoutes(at, 0, 0);
  const { length, transmission } = propagation(jet, at, routes.jet, direction);
  assert.ok(length > jet.distanceTo(at) + 20 && transmission < 0.1);
  assert.ok(direction.x < at.x && direction.z < at.z);
  assert.equal(soundRoutes(new V(-21, 1.62, -15), 0, 0).gain, 0);
});

test('the whole crescent clears the hanging bearings, trim and retaining plate', () => {
  screen.rotation.z = screenAngle(1);
  hall.updateMatrixWorld(true);
  try {
    const ray = new T.Raycaster();
    for (let i = -1; i <= 1.0001; i += 0.06)
      for (let j = -1; j <= 1.0001; j += 0.06) {
        if (!solarSurface(i, j)) continue;
        const p = heliographRay(i, j).position;
        const h = obscura.aperture;
        const spot = castAt(p);
        assert.ok(spot.x < obscura.east - 0.025 && spot.y > 3.4);
        ray.set(h, p.clone().sub(h).normalize());
        ray.near = 0.001;
        ray.far = h.distanceTo(p) - 0.005;
        const hit = ray.intersectObjects([mesh, hall])[0];
        assert.ok(!hit, JSON.stringify(hit?.point));
      }
  } finally {
    screen.rotation.z = screenAngle(0);
    hall.updateMatrixWorld(true);
  }
});

test('one shared carriage can be reversed by a fresh step after it locks', () => {
  for (const automatic of [true, false]) {
    const cam = homecoming();
    assert.equal(cam(0.25, false, false, false).close, 0);
    const first = cam(0.25, automatic, true, !automatic);
    assert.equal(first.manual, !automatic);
    const moving = cam(7, false, true, false);
    assert.equal(moving.turn, plateAt(7.25).turn);
    assert.equal(cam(0.5, false, true, true).manual, false);
    assert.equal(cam(40, true, true, true).lens, 1);
    assert.equal(cam(40, true, true, true).manual, false);
    cam(0.1, false, true, false);
    const cues = [];
    for (let i = 1; i <= changeover * 100; i++) {
      const state = cam(0.01, false, true, true);
      assert.equal(state.manual, i === 1);
      const expected = plateAt(changeover - 0.01 * i);
      for (const field of ['turn', 'close', 'holes', 'lens'])
        assert.ok(Math.abs(state[field] - expected[field]) < 1e-10);
      for (const k of ['shutter', 'movement', 'lock', 'uncap']) if (state[k]) cues.push(k);
    }
    assert.deepEqual(cues, ['shutter', 'movement', 'lock', 'uncap']);
    assert.equal(cam(50, true, true, false).close, 0);
    assert.equal(cam(50, false, true, true).lens, 1);
  }
});

test('both rear treads can start projection on a full water curtain when daylight is shut out', () => {
  for (const x of [-8.8, 8.8]) {
    const z = thresholds.jets[1];
    const rain = rainSequence();
    for (let i = 0; i < 500; i++) {
      const state = rain(0.01, i === 0 && supplyRain(x, z, 0, false), i === 0 && callProjector(x, z, false));
      assert.equal(state.time > 0, state.flow > flight(0) + 1.3);
    }
    assert.ok(!callProjector(x, z, true));
  }
});

test('the viewing tread is recessed clear of the route from the east wall to the exit', () => {
  const [x, z, w, d] = thresholds.viewing;
  assert.ok(z + d < obscura.south);
  assert.ok(z - d > -20.8);
  assert.ok(Math.abs(-10.36 - x) < w && Math.abs(-19.8 - z) < d);
});
