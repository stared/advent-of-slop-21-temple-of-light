import { circulation } from './air.ts';
import { solarShadows, directions } from './sun.ts';
import * as T from 'three';
import { build, visitor, obstacles, contacts } from './hall.ts';
import { north } from './north.ts';
import { reflector } from './reflector.ts';
import { daylight } from './spectrum.ts';
import { roof } from './grating.ts';
import { blockedNorth, northGate, eastGate, exitZ, inReturn, inMirrorRoom } from './route.ts';
import { arrival, stride, walkSpeed, runSpeed } from './motion.ts';
import { acoustics } from './sound.ts';
import { fragmentShader, vertexShader, dustVertex, dustFragment } from './light.ts';

const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
const canvas = renderer.domElement;
document.querySelector('#app')!.append(canvas);
const camera = new T.PerspectiveCamera(66, 1, 0.12, 150);
const copy = new T.PerspectiveCamera();
const target = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
const cornerView = target(),
  floorView = target(),
  wallView = target(),
  frame = target();
// Subpixel coverage matters at the tangencies of the sweeping beam and
// at the water/air boundary. Query support for this specific HDR format.
const gl = renderer.getContext() as WebGL2RenderingContext;
const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
frame.samples = samples?.includes(4) ? 4 : samples?.includes(2) ? 2 : 0;
frame.resolveDepthBuffer = false;
frame.texture.generateMipmaps = true;
frame.texture.minFilter = T.LinearMipmapLinearFilter;
const data = new Uint8Array(512 * 512);
for (let i = 0; i < data.length; i++) data[i] = Math.random() * 256;
const grain = new T.DataTexture(data, 512, 512, T.RedFormat);
grain.wrapS = grain.wrapT = T.RepeatWrapping;
grain.magFilter = T.LinearFilter;
grain.minFilter = T.LinearMipmapLinearFilter;
grain.generateMipmaps = true;
grain.needsUpdate = true;
const shadowCams: T.Camera[] = [];
for (const z of [-1.45, 0, 1.45]) {
  const cam = new T.PerspectiveCamera(70, 1, 0.08, 12);
  cam.position.set(-8.2, 1.32, z);
  cam.lookAt(-14.9, 1.65, 0);
  shadowCams.push(cam);
}
const maps = shadowCams.map(
  () => new T.WebGLRenderTarget(512, 512, { depthTexture: new T.DepthTexture(512, 512) }),
);
const air = circulation();
const uniforms = {
  slopes: { value: directions },
  solarDepth: { value: null as T.DepthTexture | null },
  cloud: { value: air.texture },
  cloudBlend: { value: 0 },
  seconds: { value: 0 },
  grain: { value: grain },
  reflectedFloor: { value: null as T.Texture | null },
  reflectedWall: { value: null as T.Texture | null },
  shadowVP: {
    value: shadowCams.map((c) => {
      c.updateMatrixWorld();
      return new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    }),
  },
  shadows: { value: maps.map((m) => m.depthTexture) },
  opening: { value: 0 },
  alignment: { value: 0 },
  gate: { value: 0 },
  bays: { value: new T.Vector2() },
  pass: { value: 0 },
  eye: { value: camera.position },
};
const mat = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms });
const { hall, architecture, floor, wall, doors, northDoors, eastDoors } = build(mat);
const { person, legs } = visitor(mat);
hall.add(person);
const solar = solarShadows(person);
uniforms.solarDepth.value = solar.depth;
const dustGeometry = new T.BufferGeometry();
const motes = new Float32Array(5700 * 3);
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
const dustUniforms = { ...uniforms, pixelHeight: { value: 0 } };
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
const wing = north(dustUniforms);
hall.add(wing.group);
const gate = northGate();
const sideGate = eastGate();
const east = daylight(dustUniforms);
hall.add(east.group);
const west = reflector({ ...dustUniforms, pipes: wing.pipes }, person);
hall.add(west.group);
let eastGap = 0;
let northGap = 0;
const depth = new T.MeshBasicMaterial();
const post = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: { image: { value: frame.texture } },
    vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    varying vec2 coord;
    uniform sampler2D image;
    void main(){
      vec3 c=textureLod(image,coord,0.).rgb;
      vec3 glow=textureLod(image,coord,3.).rgb*.07+textureLod(image,coord,5.).rgb*.087+textureLod(image,coord,7.).rgb*.07;
      c=(c+glow)*(.92-1.08*dot(coord-.5,coord-.5));
      c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      gl_FragColor=vec4(pow(c,vec3(.4545))+(grain-.5)*.021,1.);
    }`,
  }),
);
const flat = new T.OrthographicCamera();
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
  camera.fov = Math.max(78, Math.min(120, (2 * Math.atan(0.84 / camera.aspect) * 180) / Math.PI));
  camera.updateProjectionMatrix();
  frame.setSize(w, h);
  cornerView.setSize(Math.ceil(w * 0.36), Math.ceil(h * 0.36));
  floorView.setSize(Math.ceil(w * 0.59), Math.ceil(h * 0.59));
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
const shadowPose = new T.Vector4(Infinity);
const pose = new T.Vector4();
function draw() {
  uniforms.reflectedFloor.value = uniforms.reflectedWall.value = null;
  pose.set(pos.x, pos.z, person.rotation.y, legs[0]!.rotation.x);
  const outside = inReturn(pos.x, pos.z);
  const atMirror = inMirrorRoom(pos.x, pos.z);
  // Thick walls and the two dog-legs break all sight lines to the
  // original hall beyond these positions, even at the widest field of view.
  const entranceVisible = pos.z > -64 && !atMirror && (!outside || pos.z > -16);
  const northVisible = northGap > 0 && (!outside || pos.z < -74 || pos.z > -16);
  west.group.visible = false;
  east.group.visible = false;
  eastDoors.forEach((d) => (d.visible = false));
  if (outside || eastGap > 0) east.prepare(pos.x, eastGap);
  wing.group.visible = false;
  northDoors.forEach((d) => (d.visible = false));
  dust.visible = architecture.visible = floor.visible = wall.visible = false;
  person.visible = true;
  if (!pose.equals(shadowPose)) {
    if (outside && Math.abs(pos.z - roof.z) < 8.6) {
      if (pos.x > roof.x) solar.update(renderer, east.angles, 1 / (roof.y - 0.9));
      else solar.update(renderer);
    }
    // Outside either shaft the visitor cannot occlude sunlight. The
    // margins include the atlas footprint and the solar disc at the roof.
    if (!Number.isFinite(shadowPose.x) || Math.abs(pos.z - 21.32) < 1.1 || Math.abs(pos.z + 7.5) < 3.9) {
      solar.update(renderer);
    }
    if (!Number.isFinite(shadowPose.x) || pos.x < -7.7 || uniforms.bays.value.x > 0.001) {
      doors.forEach((d) => (d.visible = false));
      hall.overrideMaterial = depth;
      shadowCams.forEach((cam, i) => render(hall, cam, maps[i]!));
      hall.overrideMaterial = null;
      doors.forEach((d) => (d.visible = true));
    }
    shadowPose.copy(pose);
  }
  dust.visible = architecture.visible = entranceVisible;
  doors.forEach((d) => (d.visible = entranceVisible));
  northDoors.forEach((d) => (d.visible = entranceVisible));
  eastDoors.forEach((d) => (d.visible = entranceVisible));
  east.group.visible = outside || (eastGap > 0 && entranceVisible) || (!atMirror && pos.z < -63);
  east.floor.visible = false;
  west.group.visible = atMirror || (northVisible && pos.z < -24 && pos.z > -74);
  west.floor.visible = false;
  if (west.group.visible) west.prepare();
  person.children.forEach(
    (d) => ((d as T.Mesh).material = atMirror ? west.material : outside ? east.mat : mat),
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
  if (northVisible) wing.prepare(renderer, pos.z);
  wing.floor.visible = false;
  wall.visible = entranceVisible;
  floor.visible = false;
  uniforms.pass.value = 1;
  reflection('y', 0, floorView);
  uniforms.reflectedFloor.value = floorView.texture;
  uniforms.reflectedWall.value = wallView.texture;
  uniforms.pass.value = 0;
  person.visible = false;
  wing.floor.visible = true;
  east.floor.visible = true;
  west.floor.visible = true;
  floor.visible = entranceVisible;
  render(hall, camera, frame);
  render(post, flat, null);
}

let sound: ReturnType<typeof acoustics> | undefined;
function listen() {
  if (!sound && window.AudioContext) sound = acoustics(camera);
}
window.addEventListener('pointerdown', listen, { once: true });
window.addEventListener('keydown', listen, { once: true });
const keys = new Set<string>();
let yaw = 0,
  pitch = 0.26,
  walk = 0;
camera.position.set(0, 1.62, 36);
camera.rotation.set(pitch, yaw, 0, 'YXZ');
person.position.z = camera.position.z;
const advance = arrival();
let doorGap = 0;
function arrive(dt: number) {
  const travel = gate(dt, pos.x, pos.z);
  northGap = travel.gap;
  northDoors[0]!.position.x = -northGap;
  northDoors[1]!.position.x = northGap;
  const side = sideGate(dt, pos.x, pos.z);
  eastGap = side.gap;
  eastDoors[0]!.position.z = exitZ - eastGap;
  eastDoors[1]!.position.z = exitZ + eastGap;
  if (side.release) sound?.east(false);
  if (side.settle) sound?.east(true);
  west.advance(dt, pos.x, pos.z);
  wing.advance(dt, { x: pos.x, z: pos.z, yaw, leg: legs[0]!.rotation.x });
  if (travel.release) sound?.north(false);
  if (travel.settle) sound?.north(true);
  const state = advance(dt, contacts(pos.x, pos.z));
  if (state.release) sound?.release();
  if (state.settle) sound?.settle();
  if (state.shutter) sound?.shutter();
  if (state.shift) sound?.shift();

  doorGap = state.gap;
  uniforms.gate.value = doorGap;
  doors[0]!.position.x = -doorGap;
  doors[1]!.position.x = doorGap;
  uniforms.opening.value = state.opening;
  uniforms.alignment.value = state.alignment;
  if (state.entered) {
    const bays = uniforms.bays.value;
    bays.x = T.MathUtils.damp(bays.x, 1 - T.MathUtils.smoothstep(Math.hypot(pos.x + 11, pos.z), 4, 6), 2, dt);
    bays.y = T.MathUtils.damp(bays.y, 1 - T.MathUtils.smoothstep(Math.hypot(pos.x - 11, pos.z), 4, 6), 2, dt);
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
      blockedNorth(pos.x, pos.z, northGap, eastGap) ||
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
  person.position.set(pos.x, 0, pos.z);
  person.rotation.y = yaw;
  legs.forEach((leg, i) => (leg.rotation.x = (i ? 1 : -1) * 0.14 * Math.sin(walk) * speed));
}
// Warm the gallery shaders while the visitor is in the passage, so the
// turn into a new room does not have to wait for its programs to link.
window.setTimeout(() => void renderer.compileAsync(hall, camera), 350);
let previous: number | undefined;
document.addEventListener('visibilitychange', () => {
  previous = undefined;
});
renderer.setAnimationLoop((time) => {
  const dt = previous === undefined ? 0 : Math.min(0.1, (time - previous) * 0.001);
  previous = time;
  uniforms.seconds.value += dt;
  uniforms.cloudBlend.value = air.update(dt);
  // Keep collisions and threshold crossings precise across missed frames.
  const steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) {
    move(dt / steps);
    arrive(dt / steps);
  }
  sound?.water(wing.flow.value, wing.pipes.value);
  sound?.listen();
  draw();
});
