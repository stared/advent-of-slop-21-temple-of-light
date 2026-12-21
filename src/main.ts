import * as T from 'three';
import { build, visitor, obstacles } from './hall';
import { acoustics } from './sound';
import { fragmentShader, vertexShader, dustVertex, dustFragment } from './light';

const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
const canvas = renderer.domElement;
document.querySelector('#app')!.append(canvas);
const camera = new T.PerspectiveCamera(66, 1, 0.15, 110);
const copy = new T.PerspectiveCamera();
const target = () =>
  new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthTexture: new T.DepthTexture(1, 1) });
const cornerView = target(),
  floorView = target(),
  wallView = target(),
  frame = target();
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
for (const s of [1, -1]) {
  const cam = new T.OrthographicCamera(-3, 3, 3, -3, 0.01, 44);
  cam.position.set(12.4, 20 * s, 0);
  cam.lookAt(0, 0, 0);
  shadowCams.push(cam);
}
for (const z of [-1.45, 0, 1.45]) {
  const cam = new T.PerspectiveCamera(70, 1, 0.08, 12);
  cam.position.set(-8.2, 1.32, z);
  cam.lookAt(-14.9, 1.65, 0);
  shadowCams.push(cam);
}
const maps = shadowCams.map(
  () => new T.WebGLRenderTarget(512, 512, { depthTexture: new T.DepthTexture(512, 512) }),
);
const uniforms = {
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
  pass: { value: 0 },
  eye: { value: camera.position },
};
const mat = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms });
const { hall, architecture, floor, wall } = build(mat);
const { person, legs } = visitor(mat);
hall.add(person);
const dustGeometry = new T.BufferGeometry();
const motes = new Float32Array(10500 * 3);
for (let i = 0; i < motes.length; i += 3) {
  motes[i] = Math.random() * 24 - 12;
  motes[i + 1] = Math.random() * 15;
  motes[i + 2] = Math.random() * 5.4 - 2.7;
}
dustGeometry.setAttribute('position', new T.BufferAttribute(motes, 3));
const dustUniforms = { ...uniforms, seconds: { value: 0 }, pixelHeight: { value: 0 } };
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
  camera.fov = Math.max(63, Math.min(85, 82 - 15 * camera.aspect));
  camera.updateProjectionMatrix();
  frame.setSize(w, h);
  cornerView.setSize(Math.ceil(w * 0.36), Math.ceil(h * 0.36));
  floorView.setSize(Math.ceil(w * 0.59), Math.ceil(h * 0.59));
  wallView.setSize(Math.ceil(w * 0.76), Math.ceil(h * 0.76));
}
resize();
window.addEventListener('resize', resize);
function render(scene: T.Object3D, cam: T.Camera, to: T.WebGLRenderTarget | null) {
  dustUniforms.pixelHeight.value = to?.height ?? 0;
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
function draw() {
  uniforms.reflectedFloor.value = uniforms.reflectedWall.value = null;
  const pose = new T.Vector4(pos.x, pos.z, person.rotation.y, legs[0]!.rotation.x);
  dust.visible = architecture.visible = floor.visible = wall.visible = false;
  person.visible = true;
  if (!pose.equals(shadowPose)) {
    hall.overrideMaterial = depth;
    shadowCams.forEach((cam, i) => render(hall, cam, maps[i]!));
    hall.overrideMaterial = null;
    shadowPose.copy(pose);
  }
  dust.visible = architecture.visible = true;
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
  wall.visible = true;
  floor.visible = false;
  uniforms.pass.value = 1;
  reflection('y', 0, floorView);
  uniforms.reflectedFloor.value = floorView.texture;
  uniforms.reflectedWall.value = wallView.texture;
  uniforms.pass.value = 0;
  person.visible = false;
  floor.visible = true;
  render(hall, camera, frame);
  render(post, flat, null);
}

let step: (() => void) | undefined;
function listen() {
  if (!step && window.AudioContext) step = acoustics();
}
window.addEventListener('pointerdown', listen, { once: true });
window.addEventListener('keydown', listen, { once: true });
const keys = new Set<string>();
let yaw = -0.306,
  pitch = 0.257,
  walk = 0;
camera.position.set(-4.25, 1.62, 13.55);
if (camera.aspect < 0.8) {
  yaw = -0.39;
  pitch = 0.29;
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
  if (document.pointerLockElement === canvas) return;
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, {
    x: e.clientX,
    y: e.clientY,
    move: e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42,
  });
};
canvas.onpointermove = (e) => {
  const t = touches.get(e.pointerId);
  if (!t && document.pointerLockElement !== canvas) return;
  if (t?.move)
    stick
      .set(e.clientX - t.x, e.clientY - t.y)
      .divideScalar(58)
      .clampLength(0, 1);
  else {
    const factor = e.pointerType === 'mouse' ? 0.0026 : 0.005;
    yaw -= (t ? e.clientX - t.x : e.movementX) * factor;
    pitch -= (t ? e.clientY - t.y : e.movementY) * factor;
    if (t) {
      t.x = e.clientX;
      t.y = e.clientY;
    }
  }
};
canvas.onlostpointercapture = (e) => {
  if (touches.get(e.pointerId)?.move) stick.set(0, 0);
  touches.delete(e.pointerId);
};
canvas.ondblclick = () => canvas.requestPointerLock?.()?.catch(() => {});
const velocity = new T.Vector3();
const pos = camera.position;
function move(dt: number) {
  const key = (name: string) => +keys.has(name);
  yaw += dt * 1.48 * (key('ArrowLeft') - key('ArrowRight'));
  pitch = T.MathUtils.clamp(pitch + dt * (key('KeyE') - key('KeyQ')), -1.52, 1.52);
  const target = new T.Vector3(
    key('KeyD') - key('KeyA') + stick.x,
    0,
    key('KeyS') + key('ArrowDown') - key('KeyW') - key('ArrowUp') + stick.y,
  );
  target
    .clampLength(0, 1)
    .multiplyScalar(key('ShiftLeft') ? 4.7 : 2.68)
    .applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
  velocity.lerp(target, 1 - Math.exp(-11 * dt));
  const x0 = pos.x,
    z0 = pos.z;
  for (const axis of ['x', 'z'] as const) {
    const was = pos[axis];
    pos[axis] += dt * velocity[axis];
    if (
      Math.abs(pos.x) > 14.53 ||
      pos.z < -17.87 ||
      pos.z > 17.92 ||
      obstacles.some(([x, z, w, d]) => Math.abs(pos.x - x) < w + 0.32 && Math.abs(pos.z - z) < d + 0.32)
    )
      pos[axis] = was;
  }
  const distance = Math.hypot(pos.x - x0, pos.z - z0);
  const lastStep = Math.floor(walk / (Math.PI * 2));
  walk += distance * 7.8;
  if (lastStep !== Math.floor(walk / (Math.PI * 2))) step?.();
  pos.y = 1.62 + 0.006 * Math.sin(walk) * velocity.length();
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  person.position.set(pos.x, 0, pos.z);
  person.rotation.y = yaw;
  legs.forEach((leg, i) => (leg.rotation.x = (i ? 1 : -1) * 0.14 * Math.sin(walk * 0.5) * velocity.length()));
}
let start = 0,
  previous = 0;
renderer.setAnimationLoop((time) => {
  if (!start) start = time;
  dustUniforms.seconds.value = (time - start) * 0.001;
  const dt = Math.min(0.05, (time - previous) * 0.001);
  previous = time;
  uniforms.opening.value = T.MathUtils.smootherstep((time - start) * 0.001, 1, 5);
  move(dt);
  draw();
});
