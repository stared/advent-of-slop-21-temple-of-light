import { projectionCourt } from './court.ts';
import { ground } from './courtPlan.ts';
import { sheet } from './scan.ts';
import { paddle, wavemaker } from './wake.ts';
import { well, segment, closedEdge } from './oculus.ts';
import { angleMirrors } from './return.ts';
import { visitor } from './visitor.ts';
import { lanternShadows } from './lanterns.ts';
import { delayTable, panelX } from './polariscope.ts';
import { mirrorCamera, reflectPatch } from './mirror.ts';
import { rainbow } from './bow.ts';
import { foldedFootprint, foldNormal, bend, reveal, facePoint, fold, axisZ } from './crossing.ts';
import { causticMap } from './basin.ts';
import { vision } from './vision.ts';
import { circulation } from './air.ts';
import { solarShadows } from './sun.ts';
import { sunlight, homecoming, screenAngle, stopFraction } from './eclipse.ts';
import { projectionShadows } from './heliograph.ts';
import * as T from 'three';
import { build, obstacles, contacts, sidePanels } from './hall.ts';
import { north } from './north.ts';
import { reflector } from './reflector.ts';
import { daylight } from './spectrum.ts';
import { roof } from './grating.ts';
import {
  crosses,
  thresholds,
  returnJourney,
  blockedNorth,
  northGate,
  eastGate,
  exitZ,
  inReturn,
  inMirrorRoom,
} from './route.ts';
import { arrival, stride, walkSpeed, runSpeed } from './motion.ts';
import { acoustics } from './sound.ts';
import { optics, fragmentShader, hallVertex, dustVertex, dustFragment } from './light.ts';

const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
const canvas = renderer.domElement;
document.querySelector('#app')!.append(canvas);
const camera = new T.PerspectiveCamera(66, 1, 0.12, 150);
const copy = new T.PerspectiveCamera();
const floorEye = new T.PerspectiveCamera();
const target = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
const nested = target();
const cornerView = target(),
  floorView = target(),
  wallView = target(),
  angleMaps = angleMirrors.map(target),
  foldMap = target(),
  glassView = target(),
  frame = target();
// Subpixel coverage matters at the tangencies of the sweeping beam and
// at the water/air boundary. Query support for this specific HDR format.
const gl = renderer.getContext() as WebGL2RenderingContext;
const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
frame.samples = samples?.includes(4) ? 4 : samples?.includes(2) ? 2 : 0;
frame.depthTexture = new T.DepthTexture(1, 1);
floorView.texture.generateMipmaps = true;
floorView.texture.minFilter = T.LinearMipmapLinearFilter;
frame.texture.generateMipmaps = true;
frame.texture.minFilter = T.LinearMipmapLinearFilter;
const data = new Uint8Array(512 * 512);
// Fixed aggregate and mineral beds across visits. The motes still drift.
let seed = 864310;
for (let i = 0; i < data.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  data[i] = seed >>> 24;
}
const grain = new T.DataTexture(data, 512, 512, T.RedFormat);
grain.wrapS = grain.wrapT = T.RepeatWrapping;
grain.magFilter = T.LinearFilter;
grain.minFilter = T.LinearMipmapLinearFilter;
grain.generateMipmaps = true;
grain.needsUpdate = true;
const air = circulation();
const highAir = circulation(true);
const pool = wavemaker();
const footprint = foldedFootprint(sunlight, sheet.z);
const uniforms = {
  footprint: { value: new T.Vector4(0, 0, sheet.z, 0) },
  wake: { value: pool.texture },
  waterLevel: { value: 0 },
  disturbed: { value: false },
  delay: { value: delayTable() },
  reflectedGlass: { value: null as T.Texture | null },
  lift: { value: 0 },
  dropTable: { value: rainbow() },
  angleNorth: { value: null as T.Texture | null },
  angleBend: { value: null as T.Texture | null },
  angleSouth: { value: null as T.Texture | null },
  bendPlane: { value: new T.Vector4() },
  foldView: { value: null as T.Texture | null },
  bed: { value: null as T.Texture | null },
  slopes: { value: sunlight },
  eclipse: { value: new T.Vector4(0, 0, 0, 0) },
  projectionVP: { value: new T.Matrix4() },
  projectionDepth: { value: null as T.DepthTexture | null },
  solarDepth: { value: null as T.DepthTexture | null },
  cloud: { value: air.texture },
  columns: { value: air.columns },
  cloudBlend: { value: 0 },
  seconds: { value: 0 },
  grain: { value: grain },
  reflectedFloor: { value: null as T.Texture | null },
  reflectedWall: { value: null as T.Texture | null },
  lanternDepth: { value: null as T.DepthTexture | null },
  opening: { value: 0 },
  edgeZ: { value: closedEdge },
  floorBounce: { value: new T.Vector3() },
  alignment: { value: 0 },
  gate: { value: 0 },
  bays: { value: new T.Vector2() },
  pass: { value: 0 },
  eye: { value: camera.position },
};
const bath = causticMap(uniforms, optics);
const mat = new T.ShaderMaterial({ vertexShader: hallVertex, fragmentShader, uniforms });
const { hall, architecture, screen, setSlide, plunger, floor, wall, doors, northDoors, eastDoors } =
  build(mat);
const { person, place } = visitor(mat);
let legAngle = 0;
hall.add(person);
const lanterns = lanternShadows(person);
uniforms.lanternDepth.value = lanterns.depth;
const solar = solarShadows(person);
const heliograph = projectionShadows(person);
uniforms.projectionDepth.value = heliograph.depth;
uniforms.projectionVP.value = heliograph.matrix;
const home = homecoming();
uniforms.solarDepth.value = solar.depth;
const dustGeometry = new T.BufferGeometry();
const motes = new Float32Array(2180 * 3);
for (let i = 0; i < motes.length; i += 3) {
  if (i < 900) {
    motes[i] = Math.random() * 4 - 1.6;
    motes[i + 1] = Math.random() * 3.6;
    motes[i + 2] = 21.32 + (Math.random() - 0.5) * 0.51;
    continue;
  }
  motes[i] = Math.random() * 25 - 12;
  motes[i + 1] = Math.random() * 15;
  motes[i + 2] = Math.random() * 5.4 - 10.2;
}
dustGeometry.setAttribute('position', new T.BufferAttribute(motes, 3));
const dustUniforms = { ...uniforms, highCloud: { value: highAir.texture }, pixelHeight: { value: 0 } };
const dust = new T.Points(
  dustGeometry,
  new T.ShaderMaterial({
    uniforms: dustUniforms,
    vertexShader: dustVertex,
    fragmentShader: dustFragment,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  }),
);
hall.add(dust);
const observatory = projectionCourt(dustUniforms, person);
hall.add(observatory.group);
const wing = north(dustUniforms, person);
hall.add(wing.group);
const gate = northGate();
const sideGate = eastGate();
const passage = reveal();
let transmission = 1;
const east = daylight({ ...dustUniforms, flow: wing.flow });
hall.add(east.group);
const west = reflector({ ...dustUniforms, jetFlux: wing.jetFlux }, person);
hall.add(west.group);
let eastGap = 0;
let northGap = 0;

const expose = vision(renderer, frame, camera);
function resize() {
  const scale = Math.min(
    Math.max(1.42, devicePixelRatio),
    Math.sqrt((matchMedia('(pointer: coarse)').matches ? 990000 : 2100000) / (innerWidth * innerHeight)),
  );
  const w = Math.round(scale * innerWidth),
    h = Math.round(scale * innerHeight);
  renderer.setPixelRatio(scale);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = w / h;
  camera.fov = Math.max(71, Math.min(110, (2 * Math.atan(0.795 / camera.aspect) * 180) / Math.PI));
  camera.updateProjectionMatrix();
  frame.setSize(w, h);
  cornerView.setSize(Math.ceil(w * 0.36), Math.ceil(h * 0.36));
  floorView.setSize(Math.ceil(w * 0.8), Math.ceil(h * 0.8));
  for (const map of angleMaps) map.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  nested.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  foldMap.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  glassView.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  wallView.setSize(Math.ceil(w * 0.76), Math.ceil(h * 0.76));
}
resize();
window.addEventListener('resize', resize);
function render(scene: T.Object3D, cam: T.Camera, to: T.WebGLRenderTarget | null) {
  dustUniforms.pixelHeight.value = (to?.height ?? 0) * 0.7 * camera.projectionMatrix.elements[5]!;
  renderer.setRenderTarget(to);
  renderer.render(scene, cam);
}
function reflection(axis: 'y' | 'z', offset: number, to: T.WebGLRenderTarget) {
  copy.copy(camera);
  copy.position[axis] = 2 * offset - camera.position[axis];
  const direction = camera.getWorldDirection(new T.Vector3());
  direction[axis] *= -1;
  copy.up.applyQuaternion(camera.quaternion);
  copy.up[axis] *= -1;
  copy.lookAt(direction.add(copy.position));
  render(hall, copy, to);
}
const mirrorCorners = [-fold.halfLength, fold.halfLength].flatMap((v) =>
  [-fold.halfWidth, fold.halfWidth].map((u) => facePoint(u, v)),
);
const mirrorBounds = new T.Box3().setFromPoints(mirrorCorners);
const lens = new T.Matrix4();
const frustum = new T.Frustum();
const point = new T.Vector3();
// A line of sight can enter an adjoining chamber only through a portal.
// Include its virtual image below the pavement and the blurred fringe at
// grazing angles. Check the observer side of each threshold separately.
const openingAt = (x: number, z: number, radiusX: number, radiusZ: number, h: number) =>
  new T.Box3(
    new T.Vector3(x - radiusX, -h, z - radiusZ),
    new T.Vector3(x + radiusX, h, z + radiusZ),
  ).expandByScalar(0.35);
const pane = new T.Vector3(panelX, 0, 0);
const paneNormal = new T.Vector3(-1, 0, 0);
const paneBounds = new T.Box3(new T.Vector3(panelX, 0, -5.43), new T.Vector3(panelX, 5.75, 5.43));
const northMouth = openingAt(0, -26, 2.2, 0.15, 4);
const sideMouth = openingAt(fold.west, axisZ(fold.west), 0.2, fold.aperture, fold.ceiling);
const sideExit = openingAt(fold.east, axisZ(fold.east), 0.2, fold.aperture, fold.ceiling);
const westMouth = openingAt(-12, -57, 0.25, 2.2, 4.2);
const chamberEntry = openingAt(32, -8, 2.2, 0.15, 4);
const chamberExit = openingAt(24, -8, 2.2, 0.15, 4);
const secondEye = new T.PerspectiveCamera();

const folded = { normal: foldNormal, centre: bend, corners: mirrorCorners, bounds: mirrorBounds };
function reflections(eye: T.PerspectiveCamera, foldVisible: boolean) {
  if (foldVisible && reflectPatch(eye, copy, foldMap, folded)) {
    uniforms.pass.value = 4;
    uniforms.foldView.value = null;
    render(east.group, copy, foldMap);
    uniforms.foldView.value = foldMap.texture;
  }
  for (const [index, patch] of angleMirrors.entries()) {
    if (index === 1 ? pos.z < -21 : pos.z > -48) continue;
    if (!reflectPatch(eye, copy, angleMaps[index]!, patch)) continue;
    const slot = [uniforms.angleNorth, uniforms.angleSouth, uniforms.angleBend][index]!;
    slot.value = null;
    const direct = uniforms.angleNorth.value;
    if (index === 2) {
      // A second reflection starts with a fresh near plane. Keep its
      // image separate from the direct view into the long passage.
      copy.updateProjectionMatrix();
      const far = angleMirrors[0]!;
      if (reflectPatch(copy, secondEye, nested, far)) {
        uniforms.pass.value = 6;
        uniforms.angleNorth.value = null;
        uniforms.bendPlane.value.set(far.normal.x, 0, far.normal.z, -far.normal.dot(far.centre));
        east.floor.visible = true;
        render(east.group, secondEye, nested);
        east.floor.visible = false;
        uniforms.angleNorth.value = nested.texture;
      }
      mirrorCamera(eye, copy, patch.centre, patch.normal);
    }
    const { normal, centre } = patch;
    uniforms.bendPlane.value.set(normal.x, 0, normal.z, -normal.dot(centre));
    uniforms.pass.value = index === 2 ? 7 : 6;
    east.floor.visible = wing.floor.visible = true;
    const was = floor.visible;
    if (architecture.visible) floor.visible = true;
    const wet = wing.group.visible;
    if (index === 0 && pos.z < -57) wing.group.visible = true;
    render(hall, copy, angleMaps[index]!);
    wing.group.visible = wet;
    east.floor.visible = wing.floor.visible = false;
    floor.visible = was;
    slot.value = angleMaps[index]!.texture;
    if (index === 2) uniforms.angleNorth.value = direct;
  }
}
let poseLeg = 0;
const shadowPose = new T.Vector4(Infinity);
const pose = new T.Vector4();
function draw(dt: number) {
  uniforms.reflectedFloor.value = uniforms.reflectedWall.value = null;
  pose.set(pos.x, pos.z, person.rotation.y, pitch);
  const outside = inReturn(pos.x, pos.z);
  const insideCourt = outside && pos.z >= -8;
  const atMirror = inMirrorRoom(pos.x, pos.z);
  // Thick walls and the two dog-legs break all sight lines to the
  // original hall beyond these positions, even at the widest field of view.
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  // The receiving stone can be seen end to end through the grating
  // gallery, even before the visitor steps on the projection tread.
  const courtInSight =
    insideCourt || frustum.intersectsBox(chamberEntry) || frustum.intersectsBox(chamberExit);
  observatory.group.visible = (outside && courtInSight) || (eastGap > 0 && pos.z > -18);
  if (observatory.group.visible) observatory.prepare(renderer);
  const exitVisible = !insideCourt || frustum.intersectsBox(chamberExit);
  const passageVisible = exitVisible || frustum.intersectsBox(chamberEntry);
  const atGlass = pos.x < panelX && pos.z > -19 && pos.z < 19 && frustum.intersectsBox(paneBounds);
  const entranceVisible =
    pos.z > -64 &&
    !atMirror &&
    (!outside || (pos.z > -16 && exitVisible)) &&
    (pos.z > -26.4 || frustum.intersectsBox(northMouth));
  const atPassage =
    pos.z < -25 &&
    pos.z > -64 &&
    !atMirror &&
    (pos.x < fold.west - 0.3
      ? frustum.intersectsBox(sideMouth)
      : pos.x > fold.east + 0.3
        ? frustum.intersectsBox(sideExit)
        : true);
  const through = atPassage && uniforms.lift.value > 0;
  const northVisible = northGap > 0 && (!outside || pos.z < -72 || through);
  west.group.visible = false;
  east.group.visible = false;
  eastDoors.forEach((d) => (d.visible = false));
  if (outside || atPassage || eastGap > 0) east.prepare(pos.x, eastGap);
  wing.group.visible = false;
  northDoors.forEach((d) => (d.visible = false));
  dust.visible = architecture.visible = floor.visible = wall.visible = false;
  person.visible = true;
  if (!pose.equals(shadowPose) || poseLeg !== legAngle) {
    if (outside && Math.abs(pos.z - roof.z) < 8.6) {
      if (pos.x > roof.x) solar.update(renderer, east.angles, 1 / (roof.y - 0.9));
      else solar.update(renderer, sunlight);
    }
    // Outside either shaft the visitor cannot occlude sunlight. The
    // margins include the atlas footprint and the solar disc at the roof.
    if (
      !Number.isFinite(shadowPose.x) ||
      Math.abs(pos.z - 21.32) < 1.1 ||
      (Math.abs(pos.z + 7.5) < 3.9 && !outside)
    ) {
      solar.update(renderer, sunlight);
    }
    if (
      !Number.isFinite(shadowPose.x) ||
      uniforms.bays.value.x > 0.0001 ||
      (pos.x < -6.4 && Math.abs(pos.z) < 5.5)
    ) {
      lanterns.update(renderer);
    }
    if (!Number.isFinite(shadowPose.x) || (Math.abs(pos.z + 7.5) < 2 && Math.abs(pos.x) < 3.2))
      heliograph.update(renderer);
    shadowPose.copy(pose);
    poseLeg = legAngle;
  }
  uniforms.disturbed.value = pool.active;
  uniforms.waterLevel.value = pool.mean;
  if (pool.active && entranceVisible) pool.update();
  if (pool.active && entranceVisible && uniforms.opening.value > 0) {
    uniforms.bed.value = null;
    bath.draw(renderer);
    uniforms.bed.value = bath.texture;
  }
  dust.visible = architecture.visible = entranceVisible;
  doors.forEach((d) => (d.visible = entranceVisible));
  northDoors.forEach((d) => (d.visible = entranceVisible));
  eastDoors.forEach((d) => (d.visible = entranceVisible));
  east.group.visible =
    passageVisible &&
    (outside || atPassage || (eastGap > 0 && entranceVisible) || (!atMirror && pos.z < -48));
  const foldVisible = outside || through;
  east.floor.visible = false;
  west.group.visible =
    atMirror || (northVisible && pos.z < -24 && pos.z > -74 && frustum.intersectsBox(westMouth));
  west.floor.visible = false;
  if (west.group.visible) west.prepare();
  person.children.forEach(
    (d) =>
      ((d as T.Mesh).material = insideCourt
        ? observatory.material
        : atMirror
          ? west.material
          : outside
            ? east.mat
            : pos.z < -19
              ? wing.shader
              : mat),
  );
  if (entranceVisible && pos.z > -18.61) {
    // Reflection in two perpendicular planes is a half turn about their intersection.
    // Both mirror orders can share this view.
    uniforms.pass.value = 3;
    copy.copy(camera);
    copy.position.set(pos.x, -pos.y, -37.22 - pos.z);
    copy.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI));
    render(hall, copy, cornerView);
    uniforms.reflectedFloor.value = uniforms.reflectedWall.value = cornerView.texture;
    floor.visible = true;
    uniforms.pass.value = 2;
    reflection('z', -18.61, wallView);
  }
  if (northVisible) wing.prepare(renderer, pos.z, transmission);
  wing.floor.visible = false;
  wall.visible = entranceVisible;
  floor.visible = false;
  if (east.group.visible) {
    floorEye.copy(camera);
    floorEye.position.y *= -1;
    floorEye.up.applyQuaternion(camera.quaternion);
    floorEye.up.y *= -1;
    const sight = camera.getWorldDirection(point);
    sight.y *= -1;
    floorEye.lookAt(sight.add(floorEye.position));
    floorEye.updateMatrixWorld();
    reflections(floorEye, foldVisible);
  }
  uniforms.pass.value = 1;
  if (passageVisible) reflection('y', 0, floorView);
  uniforms.reflectedFloor.value = floorView.texture;
  uniforms.reflectedWall.value = wallView.texture;
  if (east.group.visible) reflections(camera, foldVisible);
  uniforms.reflectedGlass.value = null;
  if (atGlass && entranceVisible && mirrorCamera(camera, copy, pane, paneNormal)) {
    uniforms.pass.value = 5;
    floor.visible = true;
    wall.visible = false;
    render(hall, copy, glassView);
    uniforms.reflectedGlass.value = glassView.texture;
    wall.visible = entranceVisible;
  }
  uniforms.pass.value = 0;
  person.visible = false;
  wing.floor.visible = true;
  east.floor.visible = true;
  west.floor.visible = true;
  floor.visible = entranceVisible;
  render(hall, camera, frame);
  const airImage =
    observatory.group.visible && outside && pos.z > -16 ? observatory.scatter(renderer, camera, frame) : null;
  expose(dt, T.MathUtils.smoothstep(doorGap, 0, 2.04), airImage);
}

let sound: ReturnType<typeof acoustics> | undefined;
function prepareSound() {
  try {
    if (window.AudioContext) return acoustics(camera);
  } catch {
    // A browser may require the gesture even to allocate an audio device.
    // If audio is unavailable the walk must still work.
  }
}
const keys = new Set<string>();
let yaw = 0,
  pitch = 0.26,
  walk = 0;
camera.position.set(0, 1.62, 36);
camera.rotation.set(pitch, yaw, 0, 'YXZ');
person.position.z = camera.position.z;
const advance = arrival();
const returnedToHall = returnJourney();
let doorGap = 0;
const panelTimer = [0, 0];
function arrive(dt: number) {
  const travel = gate(dt, pos.x, pos.z);
  northGap = travel.gap;
  northDoors[0]!.position.x = -northGap;
  northDoors[1]!.position.x = northGap;
  const cross = passage(dt, pos.x, pos.z, crosses(pos.x, pos.z, thresholds.projector));
  east.shutter.position.y = cross.lift;
  if (cross.lift !== uniforms.lift.value) footprint(cross.lift, uniforms.footprint.value);
  uniforms.lift.value = cross.lift;
  transmission = cross.laser;
  if (cross.start) sound?.waterGate(false, !cross.open);
  if (cross.settle) {
    sound?.waterGate(true, cross.open);
    if (!cross.open) wing.restartScan();
  }
  const side = sideGate(dt, pos.x, pos.z);
  eastGap = side.gap;
  eastDoors[0]!.position.z = exitZ - eastGap;
  eastDoors[1]!.position.z = exitZ + eastGap;
  if (side.release) sound?.east(false);
  if (side.settle) sound?.east(true);
  west.advance(dt, pos.x, pos.z);
  wing.advance(dt, northGap);
  observatory.advance(dt, pos.x, pos.z, eastGap);
  if (travel.release) sound?.north(false);
  if (travel.settle) sound?.north(true);
  const pressed =
    Math.abs(pos.x - paddle.x) < paddle.tread / 2 && Math.abs(pos.z - paddle.z) < paddle.length / 2;
  plunger.position.y = -pool.step(dt, pressed);
  const on = contacts(pos.x, pos.z);
  const returned = returnedToHall(pos.x, pos.z);
  const state = advance(dt, on);
  if (state.release) sound?.release();
  // The door runs out against a soft stop. Leave the distant release
  // audible even when a normal stride brings the two events together.
  if (state.shutter) sound?.shutter(false);
  if (state.seated) sound?.shutter(true);

  doorGap = state.gap;
  uniforms.gate.value = doorGap;
  doors[0]!.position.x = -doorGap;
  doors[1]!.position.x = doorGap;
  const cycle = home(dt, returned, state.parked);
  if (cycle.shutter) sound?.hood(false);
  if (cycle.movement) sound?.trunnion(false);
  if (cycle.lock) sound?.trunnion(true);
  if (cycle.uncap) sound?.hood(true);
  screen.rotation.z = screenAngle(cycle.turn);
  uniforms.eclipse.value.set(cycle.close, cycle.turn, cycle.holes, cycle.lens);
  setSlide(state.edge);
  uniforms.edgeZ.value = state.edge;
  // The secondary stop is interlocked with the parked slide. They
  // can never both clip the same opening, so their fractions factor.
  const apothem = well.radius * (1 - cycle.close);
  const beam = segment(well.radius, state.edge);
  const mirror = segment(well.mirror, state.edge);
  const flux = beam.fraction * stopFraction(well.radius, apothem);
  uniforms.opening.value = flux;
  uniforms.alignment.value = mirror.fraction * stopFraction(well.mirror, apothem);
  uniforms.floorBounce.value.set(
    beam.centre,
    mirror.centre,
    Math.max(0, flux - uniforms.alignment.value * (well.mirror / well.radius) ** 2),
  );
  if (state.entered) {
    const bays = uniforms.bays.value;
    sidePanels.forEach(({ x, z, halfWidth, halfDepth }, i) => {
      const pressed = Math.abs(pos.x - x) <= halfWidth && Math.abs(pos.z - z) <= halfDepth;
      if (pressed && panelTimer[i] === 0 && bays.getComponent(i) < 0.1) sound?.relay(pos.x, pos.z);
      panelTimer[i] = pressed ? 2.45 : Math.max(0, panelTimer[i]! - dt);
      const active = panelTimer[i]! > 0;
      bays.setComponent(i, T.MathUtils.damp(bays.getComponent(i), active ? 1 : 0, active ? 2.1 : 1.04, dt));
    });
  }
}
window.onkeydown = (e) => keys.add(e.code);
window.onkeyup = (e) => keys.delete(e.code);
window.onblur = () => {
  keys.clear();
  touches.clear();
  stick.set(0, 0);
};
const touches = new Map<number, { x: number; y: number; move: boolean }>();
const stick = new T.Vector2();
canvas.onpointerdown = (e) => {
  if (e.pointerType === 'mouse') {
    if (e.button === 0 && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch(() => {});
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, {
    x: e.clientX,
    y: e.clientY,
    move: e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42,
  });
};
document.onmousemove = (e) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.002;
  pitch = T.MathUtils.clamp(pitch - e.movementY * 0.002, -1.52, 1.52);
};
document.onpointerlockchange = () => {
  if (!document.pointerLockElement) keys.clear();
  document.body.classList.toggle('aim', document.pointerLockElement === canvas);
};
canvas.onpointermove = (e) => {
  const t = touches.get(e.pointerId);
  if (!t) return;
  if (t?.move)
    stick
      .set(e.clientX - t.x, e.clientY - t.y)
      .divideScalar(58)
      .clampLength(0, 1);
  else {
    yaw -= (e.clientX - t.x) * 0.005;
    pitch -= (e.clientY - t.y) * 0.005;
    t.x = e.clientX;
    t.y = e.clientY;
  }
};
canvas.onlostpointercapture = (e) => {
  if (touches.get(e.pointerId)?.move) stick.set(0, 0);
  touches.delete(e.pointerId);
};

const velocity = new T.Vector3();
const targetVelocity = new T.Vector3();
const step = new T.Vector3();
const up = new T.Vector3(0, 1, 0);
const pos = camera.position;
function move(dt: number) {
  const key = (name: string) => +keys.has(name);
  yaw += dt * 1.48 * (key('ArrowLeft') - key('ArrowRight'));
  pitch = T.MathUtils.clamp(pitch + dt * (key('KeyE') - key('KeyQ')), -1.52, 1.52);
  targetVelocity.set(
    key('KeyD') - key('KeyA') + stick.x,
    0,
    key('KeyS') + key('ArrowDown') - key('KeyW') - key('ArrowUp') + stick.y,
  );
  targetVelocity
    .clampLength(0, 1)
    .multiplyScalar(key('ShiftLeft') || key('ShiftRight') ? runSpeed : walkSpeed)
    .applyAxisAngle(up, yaw);
  stride(velocity, targetVelocity, dt, step);
  const x0 = pos.x,
    z0 = pos.z;
  for (const axis of ['x', 'z'] as const) {
    const was = pos[axis];
    pos[axis] += step[axis];
    if (
      blockedNorth(pos.x, pos.z, northGap, eastGap, uniforms.lift.value) ||
      pos.z > 38.38 ||
      (pos.z > 17.9 && Math.abs(pos.x) > 1.57) ||
      (Math.abs(pos.z - 19.55) < 0.63 && Math.abs(pos.x) + 0.32 > doorGap) ||
      obstacles.some(([x, z, w, d]) => Math.abs(pos.x - x) < w + 0.32 && Math.abs(pos.z - z) < d + 0.32)
    ) {
      pos[axis] = was;
      velocity[axis] = 0;
    }
  }
  const distance = Math.hypot(pos.x - x0, pos.z - z0);
  // Let the reflected body stride while the gaze remains level.
  const speed = velocity.length();
  const strideLength = T.MathUtils.lerp(1.55, 2.58, T.MathUtils.smoothstep(speed, walkSpeed, runSpeed));
  walk += (distance * 2 * Math.PI) / strideLength;
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  const level = ground(pos.x, pos.z);
  pos.y = 1.62 + level;
  person.position.set(pos.x, level, pos.z);
  person.rotation.y = yaw;
  legAngle = place(pitch, yaw, velocity, walk, strideLength);
}
// Warm the gallery shaders while the visitor is in the passage, so the
// turn into a new room does not have to wait for its programs to link.
// Do this before the first frame so it cannot interrupt a walk.
person.visible = true;
solar.update(renderer, sunlight);
heliograph.update(renderer);
person.visible = false;
wing.prime(renderer, frame.samples);
void renderer.compileAsync(hall, camera);
const ready = prepareSound();
function listen() {
  sound ??= ready ?? prepareSound();
  sound?.playback(true);
}
window.addEventListener('pointerdown', listen, { once: true });
window.addEventListener('keydown', listen, { once: true });
let previous: number | undefined;
document.addEventListener('visibilitychange', () => {
  previous = undefined;
  sound?.playback(!document.hidden);
});
renderer.setAnimationLoop((time) => {
  const dt = previous === undefined ? 0 : Math.min(0.1, (time - previous) * 0.001);
  previous = time;
  uniforms.seconds.value += dt;
  uniforms.cloudBlend.value = air.update(dt);
  highAir.update(dt);
  // Keep collisions and threshold crossings precise across missed frames.
  const steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) {
    move(dt / steps);
    arrive(dt / steps);
  }
  sound?.water(wing.flow.value, wing.pipes.value, uniforms.lift.value);
  sound?.listen();
  draw(dt);
});
