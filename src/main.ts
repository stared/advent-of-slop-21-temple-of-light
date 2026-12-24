import { darkRoom } from './obscura.ts';
import { inWestPassage } from './westPlan.ts';
import { supply, tideValve, drawStone, silver as insert } from './cistern.ts';
import { waveTransfer } from './opalWake.ts';
import { escapedSun } from './escapedSun.ts';
import { returnLight } from './returnLight.ts';
import { depthFirst } from './occlusion.ts';
import { detectorVault } from './court.ts';
import { ground } from './courtPlan.ts';
import { sheet } from './scan.ts';
import { depth, paddle, southPaddle, returnBasin, sunBasin, waveAtlas, wavemaker } from './wake.ts';
import { well, segment, closedEdge } from './oculus.ts';
import { angleMirrors } from './return.ts';
import { visitor } from './visitor.ts';
import { lanternShadows } from './lanterns.ts';
import { delayTable, panelX, frontExtent, panelRelay } from './polariscope.ts';
import { mirrorCamera, reflectPatch, floorRows, reflectedRegion } from './mirror.ts';
import { rainbow } from './bow.ts';
import { foldedFootprint, foldNormal, bend, reveal, facePoint, fold, axisZ } from './crossing.ts';
import { causticMap } from './basin.ts';
import { immersed } from './immersed.ts';
import { vision } from './vision.ts';
import { circulation } from './air.ts';
import { solarShadows } from './sun.ts';
import { sunlight, homecoming, screenAngle, stopFraction } from './eclipse.ts';
import { projectionShadows } from './heliograph.ts';
import * as T from 'three';
import { build, obstacles, contacts, panelTread } from './hall.ts';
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
  seesVaults,
  eastGate,
  exitZ,
  inReturn,
  inMirrorRoom,
} from './route.ts';
import { arrival, stride, walker, walkSpeed, runSpeed } from './motion.ts';
import { acoustics } from './sound.ts';
import { optics, solarBed, fragmentShader, hallVertex, dustVertex, dustFragment } from './light.ts';

const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
const canvas = renderer.domElement;
document.querySelector('#app')!.append(canvas);
const camera = new T.PerspectiveCamera(66, 1, 0.12, 150);
const copy = new T.PerspectiveCamera();
const floorEye = new T.PerspectiveCamera();
const target = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
const nested = target();
const bounceView = target();
const origin = new T.Vector3();
const cornerView = target(),
  floorView = target(),
  risingView = target(),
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
glassView.samples = frame.samples;
frame.depthTexture = new T.DepthTexture(1, 1);
for (const view of [floorView, risingView, bounceView]) {
  view.texture.generateMipmaps = true;
  view.texture.minFilter = T.LinearMipmapLinearFilter;
}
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
const waves = waveAtlas();
const filtered = renderer.extensions.has('OES_texture_float_linear');
if (filtered) waves.minFilter = waves.magFilter = T.LinearFilter;
const pool = wavemaker(sunBasin, waves, 0);
const reservoir = wavemaker(returnBasin, waves, 1);
const silverMap = new T.WebGLCubeRenderTarget(256, {
  type: T.HalfFloatType,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
});
const silverEye = new T.CubeCamera(0.025, 90, silverMap);
silverEye.position.set(insert.x, 0.02, insert.z);
const silverBounds = new T.Box3(
  new T.Vector3(insert.x - 1.24, -0.08, insert.z - insert.length / 2 - 0.94),
  new T.Vector3(insert.x + 1.24, 0.08, insert.z + insert.length / 2 + 0.94),
);
const fill = supply();
const tide = tideValve();
let solarRequest = false;
const footprint = foldedFootprint(sunlight, sheet.z);
const uniforms = {
  footprint: { value: new T.Vector4(0, 0, sheet.z, 0) },
  wake: { value: waves },
  filtered: { value: filtered },
  aboveBath: { value: null as T.CubeTexture | null },
  southLevel: { value: 0 },
  ripple: { value: false },
  waterLevel: { value: 0 },
  fillLevel: { value: -depth },
  waterHeight: { value: 0 },
  lightProfile: { value: null as T.Texture | null },
  redistributed: { value: null as T.Texture | null },
  silverOpen: { value: 0 },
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
  risingImage: { value: null as T.Texture | null },
  reflectionLevel: { value: 0 },
  indirectBed: { value: null as T.Texture | null },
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
  analyzerPower: { value: 0 },
  pass: { value: 0 },
  eye: { value: camera.position },
};
const bath = causticMap(uniforms, optics);
const conduit = returnLight(uniforms, optics);
const deflect = waveTransfer(uniforms);
const diffuse = immersed(uniforms, solarBed);
const waterPlane = new T.Vector3();
const mat = new T.ShaderMaterial({ vertexShader: hallVertex, fragmentShader, uniforms });
const {
  hall,
  architecture,
  screen,
  setSlide,
  setStop,
  plunger,
  southPlunger,
  keyStone,
  returnValve,
  floor,
  wall,
  doors,
  northDoors,
  eastDoors,
} = build(mat);
const { person, place } = visitor(mat);
const spill = escapedSun(
  uniforms,
  optics,
  architecture.children[0] as T.Mesh,
  plunger,
  person,
  conduit.profile,
);
let legAngle = 0;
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
const dustUniforms = {
  ...uniforms,
  highCloud: { value: highAir.texture },
  roofDepth: { value: highAir.columns },
  pixelHeight: { value: 0 },
};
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
const observatory = detectorVault(dustUniforms, person);
hall.add(observatory.group);
const wing = north(dustUniforms, person);
hall.add(wing.group);
const gate = northGate();
const sideGate = eastGate();
const passage = reveal();
let transmission = 1;
const east = daylight({
  ...dustUniforms,
  ...observatory.spill,
  flow: wing.flow,
  screenField: { value: lanterns.screenField },
});
hall.add(east.group);
const west = reflector({ ...dustUniforms, jetFlux: wing.jetFlux }, person, wing.jetState);
hall.add(west.group);
const chamber = darkRoom(uniforms, person, west.received);
hall.add(chamber.mesh);
// The visitor changes materials between rooms and is never part of the masonry.
depthFirst(hall, [wing.shader, east.mat]);
hall.add(person);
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
  risingView.setSize(Math.ceil(w * 0.72), Math.ceil(h * 0.72));
  floorView.setSize(Math.ceil(w * 0.8), Math.ceil(h * 0.8));
  for (const map of angleMaps) map.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  bounceView.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  nested.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  foldMap.setSize(Math.ceil(w * 0.62), Math.ceil(h * 0.62));
  glassView.setSize(Math.ceil(w * 0.85), Math.ceil(h * 0.85));
  wallView.setSize(Math.ceil(w * 0.76), Math.ceil(h * 0.76));
}
resize();
window.addEventListener('resize', resize);
function render(scene: T.Object3D, cam: T.Camera, to: T.WebGLRenderTarget | null) {
  dustUniforms.pixelHeight.value = (to?.height ?? 0) * 0.7 * camera.projectionMatrix.elements[5]!;
  renderer.setRenderTarget(to);
  renderer.render(scene, cam);
}
const mirrorCorners = [-fold.halfLength, fold.halfLength].flatMap((v) =>
  [-fold.halfWidth, fold.halfWidth].map((u) => facePoint(u, v)),
);
const mirrorBounds = new T.Box3().setFromPoints(mirrorCorners);
const lens = new T.Matrix4();
const frustum = new T.Frustum();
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
const paneZ = frontExtent + 0.03;
const paneBounds = new T.Box3(new T.Vector3(panelX, 0, -paneZ), new T.Vector3(panelX, 5.75, paneZ));
const analyzerPane = {
  centre: pane,
  normal: paneNormal,
  bounds: paneBounds,
  corners: [0, 5.75].flatMap((y) => [-paneZ, paneZ].map((z) => new T.Vector3(panelX, y, z))),
};
// The wall mirror is seen directly and again below the waterline.
// Keep the full double reflection for disturbed water, whose normals
// can redirect a ray outside the undisturbed virtual disk.
const wallDisk = {
  centre: new T.Vector3(-10.56, 3.8, -18.61),
  normal: new T.Vector3(0, 0, 1),
  corners: [-3.32, 3.32].flatMap((dx) =>
    [-3.32, 3.32].map((dy) => new T.Vector3(-10.56 + dx, 3.8 + dy, -18.61)),
  ),
};
const wallPatch = { ...wallDisk, bounds: new T.Box3().setFromPoints(wallDisk.corners) };
const lowerDisk = wallPatch.bounds.clone();
lowerDisk.max.y = -wallPatch.bounds.min.y;
lowerDisk.min.y = -wallPatch.bounds.max.y;
lowerDisk.expandByScalar(0.7);
const northMouth = openingAt(0, -26, 2.2, 0.15, 4);
const tunnelMouth = openingAt(0, -64, 2.2, 0.3, 4);
const firstGate = openingAt(0, -19.33, 2.24, 0.34, 4);
const aisleMouths = [-8.8, 8.8].map((x) => openingAt(x, -49.5, 2.15, 0.62, 4));
const sideMouth = openingAt(fold.west, axisZ(fold.west), 0.2, fold.aperture, fold.ceiling);
const sideExit = openingAt(fold.east, axisZ(fold.east), 0.2, fold.aperture, fold.ceiling);
const westMouth = openingAt(-12, -57, 0.25, 2.2, 4.2);
const chamberEntry = openingAt(32, -8, 2.2, 0.15, 4);
const homeGate = openingAt(15.29, exitZ, 0.36, 2.24, 4);
const chamberExit = openingAt(24, -8, 2.2, 0.15, 4);
const secondEye = new T.PerspectiveCamera();

const folded = { normal: foldNormal, centre: bend, corners: mirrorCorners, bounds: mirrorBounds };
// Two plates can see the first hall's floor from above. Start
// with their virtual camera, remove its oblique clip and reflect it
// in the floor. The two passes consume the same buffer in sequence.
function beyondPlate(plate: T.WebGLRenderTarget, centre: T.Vector3, normal: T.Vector3) {
  if (!reflectedRegion(copy, plate, bounceView, pool.active)) return;
  copy.updateProjectionMatrix();
  if (mirrorCamera(copy, secondEye, origin, up)) {
    uniforms.pass.value = 1;
    render(hall, secondEye, bounceView);
    uniforms.reflectedFloor.value = bounceView.texture;
  }
  mirrorCamera(camera, copy, centre, normal);
}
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
    // A view through the south mirror can contain the first hall's
    // polished floor. Its reflected image must use the virtual eye
    // behind this plate. Sampling the direct floor would show the
    // gallery behind the visitor superimposed on the first hall.
    const directFloor = uniforms.reflectedFloor.value;
    if (index === 1 && eye === camera && architecture.visible && eastGap > 0) {
      beyondPlate(angleMaps[index]!, patch.centre, patch.normal);
    }
    const { normal, centre } = patch;
    uniforms.bendPlane.value.set(normal.x, 0, normal.z, -normal.dot(centre));
    uniforms.pass.value = index === 2 ? 7 : 6;
    east.floor.visible = wing.floor.visible = true;
    const was = floor.visible;
    if (architecture.visible && eye === camera) floor.visible = true;
    const wet = wing.group.visible;
    if (index === 0 && pos.z < -57) wing.group.visible = true;
    render(hall, copy, angleMaps[index]!);
    uniforms.reflectedFloor.value = directFloor;
    wing.group.visible = wet;
    east.floor.visible = wing.floor.visible = false;
    floor.visible = was;
    slot.value = angleMaps[index]!.texture;
    if (index === 2) uniforms.angleNorth.value = direct;
  }
}
let poseLeg = 0;
let columnVersion = -1,
  silverDirty = true;
let bedDirty = true,
  eastDirty = true,
  returnDirty = true,
  bedShadow = false,
  lastSilver = -1,
  lastOpening = -1,
  lastHeight = -1,
  afterWave = false,
  lastLevel = -1;
const shadowPose = new T.Vector4(Infinity);
const pose = new T.Vector4();
function draw(dt: number) {
  uniforms.risingImage.value = null;
  uniforms.reflectedFloor.value = uniforms.reflectedWall.value = null;
  pose.set(pos.x, pos.z, person.rotation.y, pitch);
  const outside = inReturn(pos.x, pos.z);
  const insideCourt = outside && pos.z >= -8;
  const atMirror = inMirrorRoom(pos.x, pos.z);
  const passageWest = inWestPassage(pos.x, pos.z);
  chamber.mesh.visible = false;
  const adaptation = chamber.advance(pos.x, pos.z);
  // Thick walls and the two dog-legs break all sight lines to the
  // original hall beyond these positions, even at the widest field of view.
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  // The reflecting walk continues through both doorways into the vault.
  const courtInSight =
    insideCourt || frustum.intersectsBox(chamberEntry) || frustum.intersectsBox(chamberExit);
  observatory.group.visible = (outside && courtInSight) || (eastGap > 0 && pos.z > -18);
  if (observatory.group.visible || (outside && pos.z > -17)) observatory.prepare(renderer);
  const exitVisible = !insideCourt || frustum.intersectsBox(chamberExit);
  const passageVisible = exitVisible || frustum.intersectsBox(chamberEntry);
  const fromArm = outside && !insideCourt && pos.z > -15.85 && pos.x < 27;
  const atGlass =
    pos.z > -19 && pos.z < 19 && (!outside || (fromArm && eastGap > 0)) && frustum.intersectsBox(paneBounds);
  paneNormal.x = pos.x < panelX ? -1 : 1;
  // A sightline between the rain and the jets has to cross one of
  // two short aisles. Include virtual portals below the floor as well.
  const aisleVisible = pos.z > -50.32 || aisleMouths.some((box) => frustum.intersectsBox(box));
  const entranceVisible = passageWest
    ? pos.z > -17.5
    : pos.z > -64 &&
      !atMirror &&
      (!outside || ((fromArm || insideCourt) && exitVisible)) &&
      (pos.z > -26.4 || (aisleVisible && frustum.intersectsBox(northMouth)));
  // The eastern jamb can already be seen from the projector tread
  // and at a grazing angle through both doors of the north passage.
  const sightToRain =
    pos.z < -18.5 ||
    (!outside && northGap > 0 && frustum.intersectsBox(firstGate) && frustum.intersectsBox(northMouth));
  const atPassage =
    !passageWest &&
    aisleVisible &&
    sightToRain &&
    pos.z > -64 &&
    !atMirror &&
    (pos.x < fold.west - 0.3
      ? frustum.intersectsBox(sideMouth)
      : pos.x > fold.east + 0.3
        ? frustum.intersectsBox(sideExit)
        : true);
  const through = atPassage && uniforms.lift.value > 0;
  const northVisible =
    !passageWest &&
    seesVaults(pos.z, outside, through, northGap, atGlass || frustum.intersectsBox(firstGate));
  const atTunnel = !atMirror && pos.z < -48 && (pos.z < -63.55 || frustum.intersectsBox(tunnelMouth));
  west.group.visible = false;
  east.group.visible = false;
  eastDoors.forEach((d) => (d.visible = false));
  if (outside || atPassage || eastGap > 0) east.prepare(pos.x, eastGap);
  wing.group.visible = false;
  northDoors.forEach((d) => (d.visible = false));
  dust.visible = architecture.visible = floor.visible = wall.visible = false;
  person.visible = true;
  if (!pose.equals(shadowPose) || poseLeg !== legAngle) {
    silverDirty = true;
    // Redraw both when the shadow changes and when it leaves the bed.
    const casts = Math.abs(pos.z + 7.5) < 3.9 && pos.x > -4 && pos.x < 5;
    eastDirty ||= bedShadow || casts;
    bedDirty ||= bedShadow || casts;
    bedShadow = casts;
    const reset = !Number.isFinite(shadowPose.x);
    // Outside either shaft the visitor cannot occlude sunlight. The
    // margins include the atlas footprint and the solar disc at the roof.
    if (outside && Math.abs(pos.z - roof.z) < 8.6) {
      if (pos.x > roof.x) solar.update(renderer, east.angles, 1 / (roof.y - 0.9));
      else solar.update(renderer, sunlight);
    } else if (reset || Math.abs(pos.z - 21.32) < 1.1 || (Math.abs(pos.z + 7.5) < 3.9 && !outside)) {
      solar.update(renderer, sunlight);
    }
    lanterns.update(renderer, pos.x, pos.z, reset);
    if (reset || (Math.abs(pos.z + 7.5) < 2 && Math.abs(pos.x) < 3.2)) heliograph.update(renderer);
    shadowPose.copy(pose);
    poseLeg = legAngle;
  }
  uniforms.disturbed.value = pool.active;
  uniforms.waterLevel.value = pool.mean;
  uniforms.ripple.value = reservoir.active;
  uniforms.southLevel.value = reservoir.mean;
  if (reservoir.active && (entranceVisible || chamber.exposed.value)) reservoir.update();
  if (pool.active && (entranceVisible || chamber.exposed.value)) pool.update();
  const silver = uniforms.silverOpen.value,
    opening = uniforms.opening.value;
  const level = uniforms.fillLevel.value;
  // Keep the receiver coupled to the changing incident column even
  // with no movement and a stationary shadow. Each advection step
  // publishes a new pair of optical-depth fields.
  if (columnVersion !== air.columns.version) {
    bedDirty = eastDirty = true;
    silverDirty = true;
    columnVersion = air.columns.version;
  }
  silverDirty ||= opening !== lastOpening || silver !== lastSilver;
  eastDirty ||= opening !== lastOpening || level !== lastLevel;
  bedDirty ||= pool.active || silver !== lastSilver || eastDirty;
  const height = uniforms.waterHeight.value;
  const refresh = bedDirty && level > -depth && (entranceVisible || chamber.exposed.value) && opening > 0;
  if (refresh) {
    lastLevel = level;
    lastSilver = silver;
    lastOpening = opening;
    bedDirty = pool.active;
    if (pool.active || silver > 0) {
      uniforms.bed.value = null;
      bath.draw(renderer);
      uniforms.bed.value = bath.texture;
    }
  }
  // Radiance transport is linear. The south bath only needs a new
  // response when its own optical geometry changes. Different incident
  // power from the first pool scales all orders by the same amount.
  returnDirty ||= height !== lastHeight || reservoir.active || afterWave;
  const transfer =
    silver > 0 && opening > 0 && (entranceVisible || chamber.exposed.value) && (refresh || returnDirty);
  if (transfer) {
    conduit.draw(renderer, refresh, returnDirty);
    if (pool.active) spill(renderer);
    uniforms.lightProfile.value = conduit.texture;
    if (reservoir.active) {
      deflect.draw(renderer);
      uniforms.redistributed.value = deflect.texture;
    }
    lastHeight = height;
    afterWave = reservoir.active;
  }
  if (refresh || transfer) {
    diffuse.draw(renderer, refresh, transfer && height > 0 && returnDirty, eastDirty);
    if (refresh) eastDirty = false;
    if (transfer) returnDirty = false;
    uniforms.indirectBed.value = diffuse.texture;
  }
  if (chamber.exposed.value) {
    person.visible = false;
    dust.visible = architecture.visible = true;
    doors.forEach((d) => (d.visible = true));
    northDoors.forEach((d) => (d.visible = true));
    eastDoors.forEach((d) => (d.visible = true));
    chamber.capture(renderer, hall, floor);
    person.visible = true;
  }
  chamber.mesh.visible = passageWest || atMirror || entranceVisible;
  dust.visible = architecture.visible = entranceVisible;
  doors.forEach((d) => (d.visible = entranceVisible));
  northDoors.forEach((d) => (d.visible = entranceVisible));
  eastDoors.forEach((d) => (d.visible = entranceVisible));
  const atHome =
    eastGap > 0 &&
    entranceVisible &&
    (atGlass ||
      pool.active ||
      frustum.intersectsBox(homeGate) ||
      frustum.intersectsBox(lowerDisk) ||
      frustum.intersectsBox(wallPatch.bounds));
  east.group.visible = passageVisible && (outside || atPassage || atHome || atTunnel);
  const galleryVisible =
    (outside && !fromArm && (!insideCourt || frustum.intersectsBox(chamberEntry))) || atTunnel || atPassage;
  east.showGallery(galleryVisible);
  const foldVisible = galleryVisible && (outside || through);
  if (galleryVisible && east.group.visible) east.collect(renderer);
  east.floor.visible = false;
  west.group.visible =
    atMirror ||
    (passageWest && pos.z < -30) ||
    (northVisible && pos.z < -24 && pos.z > -74 && frustum.intersectsBox(westMouth));
  west.floor.visible = false;
  if (west.group.visible || passageWest) west.prepare();
  person.children.forEach(
    (d) =>
      ((d as T.Mesh).material = passageWest
        ? chamber.clothing
        : insideCourt
          ? observatory.material
          : atMirror
            ? west.material
            : outside
              ? east.mat
              : pos.z < -19
                ? wing.shader
                : mat),
  );
  // Radiance outside the escape cone is supplied by the submerged
  // surfaces. Inside it, follow Snell into a live view of the room.
  // Never bind the cube to a sampler while drawing into it.
  if (silverDirty && silver > 0 && entranceVisible && (frustum.intersectsBox(silverBounds) || atGlass)) {
    silverDirty = false;
    uniforms.aboveBath.value = null;
    uniforms.pass.value = 8;
    wall.visible = true;
    floor.visible = false;
    silverEye.update(renderer, hall);
    wall.visible = false;
    uniforms.aboveBath.value = silverMap.texture;
  }
  const facingWall = entranceVisible && pos.z > -18.61;
  const directDisk = facingWall && frustum.intersectsBox(wallPatch.bounds);
  if (facingWall && (directDisk || pool.active || frustum.intersectsBox(lowerDisk))) {
    // Reflection in two perpendicular planes is a half turn about their intersection.
    // Both mirror orders can share this view.
    uniforms.pass.value = 3;
    copy.copy(camera);
    copy.position.set(pos.x, -pos.y, -37.22 - pos.z);
    copy.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI));
    render(hall, copy, cornerView);
    uniforms.reflectedFloor.value = uniforms.reflectedWall.value = cornerView.texture;
    if (directDisk && reflectPatch(camera, copy, wallView, wallPatch)) {
      floor.visible = true;
      uniforms.pass.value = 2;
      render(hall, copy, wallView);
    }
  }
  if (northVisible) wing.prepare(renderer, pos.z, transmission);
  wing.floor.visible = false;
  wall.visible = entranceVisible;
  floor.visible = false;
  const rows = passageVisible || insideCourt ? floorRows(camera, floorView.height) : 0;
  if (rows > 0) {
    floorView.scissor.set(0, 0, floorView.width, rows);
    floorView.scissorTest = rows < floorView.height;
    if (mirrorCamera(camera, floorEye, origin, up)) {
      if (east.group.visible) {
        // Each mirror in the floor starts its own oblique frustum.
        floorEye.updateProjectionMatrix();
        reflections(floorEye, foldVisible);
        mirrorCamera(camera, floorEye, origin, up);
      }
      uniforms.pass.value = 1;
      render(hall, floorEye, floorView);
      // The dry walk and rising free surface have distinct virtual eyes.
      // Keep the reflection of nearby stone and the visitor at the right depth.
      // The independent valve is interlocked with the first float,
      // so only one free surface can be partway up at a time.
      const movingLevel = level < 0 ? level : height - depth;
      if (
        entranceVisible &&
        movingLevel > -depth &&
        movingLevel < 0 &&
        mirrorCamera(camera, floorEye, waterPlane.set(0, movingLevel, 0), up)
      ) {
        uniforms.reflectionLevel.value = movingLevel;
        render(hall, floorEye, risingView);
        uniforms.risingImage.value = risingView.texture;
        uniforms.reflectionLevel.value = 0;
      }
    }
  }
  uniforms.reflectedFloor.value = floorView.texture;
  uniforms.reflectedWall.value = wallView.texture;
  if (east.group.visible) reflections(camera, foldVisible);
  uniforms.reflectedGlass.value = null;
  if (atGlass && entranceVisible && reflectPatch(camera, copy, glassView, analyzerPane)) {
    wall.visible = false;
    beyondPlate(glassView, pane, paneNormal);
    uniforms.pass.value = 5;
    floor.visible = true;
    render(hall, copy, glassView);
    uniforms.reflectedFloor.value = floorView.texture;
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
  expose(
    dt,
    T.MathUtils.smoothstep(doorGap, 0, 2.04),
    adaptation.range,
    adaptation.scale,
    outside ? T.MathUtils.smoothstep(pos.z, -13.6, -7.2) * T.MathUtils.smoothstep(pos.x, 19, 23.4) : 0,
  );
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
const panel = panelRelay();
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
  const release = observatory.advance(dt, pos.x, pos.z);
  const side = sideGate(dt, pos.x, pos.z, release || uniforms.silverOpen.value === 1);
  eastGap = side.gap;
  eastDoors[0]!.position.z = exitZ - eastGap;
  eastDoors[1]!.position.z = exitZ + eastGap;
  if (side.release) sound?.east(false);
  if (side.settle) sound?.east(true);
  west.advance(dt, pos.x, pos.z);
  wing.advance(dt, northGap, cross.open);
  observatory.setOpening(eastGap);
  if (travel.release) sound?.north(false);
  if (travel.settle) sound?.north(true);
  const pressed =
    Math.abs(pos.x - paddle.x) < paddle.tread / 2 && Math.abs(pos.z - paddle.z) < paddle.length / 2;

  const on = contacts(pos.x, pos.z);
  const returned = returnedToHall(pos.x, pos.z);
  const state = advance(dt, on);
  const atPanel =
    Math.abs(pos.x - panelTread.x) <= panelTread.halfWidth &&
    Math.abs(pos.z - panelTread.z) <= panelTread.halfDepth;
  const water = fill(dt, pos.x, pos.z, state.parked, pressed || atPanel || northGap > 0);
  if (water.click) sound?.relay(pos.x, pos.z);
  keyStone.position.y = T.MathUtils.damp(keyStone.position.y, water.latched ? -0.024 : 0, 14, dt);
  uniforms.fillLevel.value = water.height - depth;
  uniforms.silverOpen.value = water.exposed;
  const onStone = crosses(pos.x, pos.z, thresholds.viewing);
  const cycle = home(dt, returned, state.parked, onStone, solarRequest);
  const current = tide(dt, pos.x, pos.z, water.exposed === 1, cycle.daylight);
  solarRequest = current.demand;
  uniforms.waterHeight.value = current.height;
  returnValve.position.y = T.MathUtils.damp(returnValve.position.y, current.down ? -0.022 : 0, 14, dt);
  if (current.click) sound?.relay(drawStone.x, drawStone.z);
  plunger.position.y = -pool.step(dt, pressed && water.height === depth);
  const kick =
    Math.abs(pos.x - southPaddle.x) < southPaddle.tread / 2 &&
    Math.abs(pos.z - southPaddle.z) < southPaddle.length / 2;
  southPlunger.position.y = -reservoir.step(dt, kick && current.height === depth, current.height);
  if (state.release) sound?.release();
  // The door runs out against a soft stop. Leave the distant release
  // audible even when a normal stride brings the two events together.
  if (state.shutter) sound?.shutter(false);
  if (state.seated) sound?.shutter(true);

  doorGap = state.gap;
  uniforms.gate.value = doorGap;
  doors[0]!.position.x = -doorGap;
  doors[1]!.position.x = doorGap;
  chamber.tread.position.y = T.MathUtils.damp(chamber.tread.position.y, onStone ? -0.009 : 0, 13, dt);
  if (cycle.manual) sound?.relay(pos.x, pos.z);
  if (cycle.shutter) sound?.hood(false);
  if (cycle.movement) sound?.trunnion(false);
  if (cycle.lock) sound?.trunnion(true);
  if (cycle.uncap) sound?.hood(true);
  screen.rotation.z = screenAngle(cycle.turn);
  uniforms.eclipse.value.set(cycle.close, cycle.turn, cycle.holes, cycle.lens);
  setSlide(state.edge);
  setStop(cycle.close, cycle.holes);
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
    const power = uniforms.analyzerPower;
    const light = panel(dt, atPanel, water.height === depth);
    if (light.click && !water.click && power.value < 0.1) sound?.relay(pos.x, pos.z);
    power.value = T.MathUtils.damp(power.value, light.on ? 1 : 0, light.on ? 2.1 : 1.04, dt);
  }
}
const touches = new Map<number, { x: number; y: number; move: boolean }>();
const stick = new T.Vector2();
// Some embedded views accept the click but never grant pointer lock.
// Until it arrives we can still turn on pointer motion, and continue
// a turn at the edge of the screen without holding a mouse button.
let freeMouse: T.Vector2 | undefined;
const edgeTurn = new T.Vector2();
function releaseMouse() {
  freeMouse = undefined;
  edgeTurn.set(0, 0);
  document.body.classList.toggle('aim', document.pointerLockElement === canvas);
}
function cancelInput() {
  keys.clear();
  touches.clear();
  stick.set(0, 0);
  releaseMouse();
}
window.onkeydown = (e) => {
  if (e.code === 'Escape') {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    cancelInput();
  } else keys.add(e.code);
};
window.onkeyup = (e) => keys.delete(e.code);
window.onblur = cancelInput;
canvas.onpointerdown = (e) => {
  if (e.pointerType === 'mouse') {
    if (e.button !== 0 || document.pointerLockElement) return;
    if (freeMouse) {
      cancelInput();
      return;
    }
    freeMouse = new T.Vector2(e.clientX, e.clientY);
    document.body.classList.add('aim');
    try {
      canvas.requestPointerLock?.()?.catch(() => {});
    } catch {
      // Keep using the bounded cursor when capture is unavailable.
    }
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, {
    x: e.clientX,
    y: e.clientY,
    move: e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42,
  });
};
const edgeSpeed = (x: number, span: number) =>
  T.MathUtils.smoothstep(x, span - 40, span) - T.MathUtils.smoothstep(span - x, span - 40, span);
document.onmousemove = (e) => {
  let dx = e.movementX,
    dy = e.movementY;
  if (document.pointerLockElement !== canvas) {
    if (!freeMouse) return;
    dx = e.clientX - freeMouse.x;
    dy = e.clientY - freeMouse.y;
    freeMouse.set(e.clientX, e.clientY);
    edgeTurn.set(edgeSpeed(e.clientX, innerWidth), edgeSpeed(e.clientY, innerHeight));
  }
  yaw -= dx * 0.002;
  pitch = T.MathUtils.clamp(pitch - dy * 0.002, -1.52, 1.52);
};
canvas.onmouseleave = () => {
  if (freeMouse) cancelInput();
};
document.onpointerlockchange = () => {
  if (!document.pointerLockElement) keys.clear();
  releaseMouse();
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
const walkRoom = walker(
  (x, z, contact) =>
    blockedNorth(x, z, northGap, eastGap, uniforms.lift.value, contact) ||
    z > 38.38 ||
    (z > 17.9 && Math.abs(x) > 1.57) ||
    (Math.abs(z - 19.55) < 0.63 && Math.abs(x) + 0.32 > doorGap) ||
    obstacles.some(([cx, cz, w, d]) => Math.abs(x - cx) < w + 0.32 && Math.abs(z - cz) < d + 0.32),
);
function move(dt: number) {
  const key = (name: string) => +keys.has(name);
  yaw += dt * 1.48 * (key('ArrowLeft') - key('ArrowRight') - edgeTurn.x);
  pitch = T.MathUtils.clamp(pitch + dt * (key('KeyE') - key('KeyQ') - edgeTurn.y), -1.52, 1.52);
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
  walkRoom(pos, velocity, step);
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
// A material compile alone leaves some drivers waiting for a real
// draw with the correct MSAA and depth attachments. Prepare both the
// primary and reflected pipelines before walking. Include the offscreen
// collector pass first needed when the far jamb comes into view.
function prime() {
  const before = renderer.getRenderTarget();
  person.visible = true;
  solar.update(renderer, sunlight);
  heliograph.update(renderer);
  lanterns.update(renderer, pos.x, pos.z, true);
  person.visible = false;
  // The paddle is often pressed mid-stride. Allocate the caustic atlas
  // and run its additive pass now, while the shutter is still closed.
  bath.draw(renderer);
  uniforms.bed.value = bath.texture;
  conduit.draw(renderer, true);
  spill(renderer);
  uniforms.lightProfile.value = conduit.texture;
  uniforms.waterHeight.value = depth;
  deflect.draw(renderer);
  uniforms.redistributed.value = deflect.texture;
  uniforms.waterHeight.value = 0;
  diffuse.draw(renderer, true, true);
  uniforms.indirectBed.value = diffuse.texture;
  wing.prime(renderer);
  chamber.prime(renderer);
  east.prepare(pos.x, 0);
  east.collect(renderer);
  west.prepare();
  observatory.prepare(renderer);
  const view = new T.PerspectiveCamera(71, 1, 0.12, 100);
  const views: [T.Object3D, number, number][] = [
    [chamber.mesh, -11, -20],
    [wing.group, 0, -15],
    [east.group, 32, -30],
    [west.group, -28, -48],
    [observatory.group, 32, 12],
  ];
  for (const count of frame.samples ? [0, frame.samples] : [0]) {
    const target = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: count });
    if (count === frame.samples) target.depthTexture = new T.DepthTexture(8, 8);
    renderer.setRenderTarget(target);
    for (const [room, x, z] of views) {
      view.position.set(x, 1.62, z);
      renderer.render(room, view);
    }
    renderer.setRenderTarget(before);
    target.dispose();
  }
}
prime();
void renderer.compileAsync(hall, camera);
const ready = prepareSound();
function listen() {
  sound ??= ready ?? prepareSound();
  sound?.playback(true);
}
window.addEventListener('pointerdown', listen, { once: true });
window.addEventListener('keydown', listen, { once: true });
let previous: number | undefined;
// A restored WebGL context has fresh texture storage. Invalidate the
// cached pose and exposure even if the visitor didn't move while hidden.
let displayLost = false;
function playback() {
  previous = undefined;
  const running = !document.hidden && !displayLost;
  if (!running) cancelInput();
  sound?.playback(running);
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  displayLost = true;
  playback();
});
canvas.addEventListener('webglcontextrestored', () => {
  displayLost = false;
  bedDirty = eastDirty = returnDirty = true;
  shadowPose.x = Infinity;
  chamber.prime(renderer);
  observatory.invalidate();
  playback();
});
document.addEventListener('visibilitychange', playback);
renderer.setAnimationLoop((time) => {
  if (displayLost || document.hidden) return;
  const dt = previous === undefined ? 0 : Math.min(0.1, (time - previous) * 0.001);
  previous = time;
  uniforms.seconds.value += dt;
  uniforms.cloudBlend.value = air.update(
    dt,
    1 + uniforms.fillLevel.value / depth,
    uniforms.waterHeight.value / depth,
  );
  highAir.update(dt);
  // Keep collisions and threshold crossings precise across missed frames.
  const steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) {
    move(dt / steps);
    arrive(dt / steps);
  }
  sound?.water(wing.flow.value, wing.pipes.value, uniforms.lift.value, northGap);
  sound?.listen();
  draw(dt);
});
