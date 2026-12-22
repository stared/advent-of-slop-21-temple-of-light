import { glass } from './polariscope.ts';
import * as T from 'three';
import { waterIndex } from './jet.ts';

// Rectangular stilling basins, with weak continuous forcing from the
// recirculation slots. Linear standing modes close against all four walls.
export const depth = 0.66;
export const poolWidth = 2.16;
export const poolLength = 12.08;
export const bedWidth = poolWidth + depth + 0.04;
export const mapSize = 1280;
export const bathX = 2.96;
export const bathZ = -8.5;
export const centreZ = -7.5;
const harmonics = [
  [3, 20, 0.0095, 0.43],
  [9, 19, 0.0051, 1.35],
  [4, 52, 0.0034, 1.72],
  [16, 49, 0.0031, 2.4],
  [13, 95, 0.0023, 4.7],
  [24, 42, 0.00177, 3.8],
  [8, 148, 0.00149, 2.9],
  [22, 103, 0.0016, 5.25],
  [27, 134, 0.00133, 1.1],
  [16, 224, 0.00082, 3.2],
];
function modesFor(width: number, length: number, depth: number, scale: number) {
  return harmonics.map(([m, n, amplitude, phase]) => {
    const x = (m! * Math.PI) / width,
      z = (n! * Math.PI) / length;
    const k = Math.hypot(x, z);
    const omega = Math.sqrt((9.81 * k + 7.2e-5 * k ** 3) * Math.tanh(k * depth));
    return { x, z, amplitude: amplitude! * scale, phase: phase!, omega };
  });
}
export const modes = modesFor(poolWidth, poolLength, depth, 1);
export const longModes = modesFor(8.7, 15.12, 1.08, 0.72);
export function modeAt(u: number, v: number, t: number, side: number) {
  const water = new T.Vector3();
  for (const mode of modes) {
    const c = mode.amplitude * Math.cos(t * mode.omega + side * mode.phase);
    const a = mode.x * u,
      b = mode.z * v;
    water.x += c * mode.x * Math.sin(a) * Math.cos(b);
    water.z += c * mode.z * Math.cos(a) * Math.sin(b);
    water.y += c * Math.cos(a) * Math.cos(b);
  }
  return water;
}

// For the sunlight in these channels, only the west wall can intercept
// a ray on its way to the bed. Unfold it outwards at the floor joint.
export function landing(x: number, z: number, side: number, h: number, dir: T.Vector3) {
  const low = side * bathX - poolWidth * 0.5;
  const bedT = -(depth + h) / dir.y;
  const wallT = (low - x) / dir.x;
  if (wallT < 0 || wallT > bedT) return new T.Vector2(x + dir.x * bedT, z + dir.z * bedT);
  return new T.Vector2(low - (depth + h + dir.y * wallT), z + dir.z * wallT);
}

// Position, normal and refraction all come from the same functions. Keep
// water on an indexed grid with separate boundaries for the stone coping.
export function poolMesh(mat: T.Material, x: number, z: number, width: number, length: number) {
  const g = new T.PlaneGeometry(width, length, 128, 448).rotateX(-Math.PI / 2).translate(x, 0, z);
  const a = new Float32Array(g.attributes.position!.count * 4);
  for (let i = 0; i < a.length; i += 4) {
    a[i] = 0.024;
    a[i + 1] = 0.043;
    a[i + 2] = 0.061;
    a[i + 3] = 12;
  }
  g.setAttribute('finish', new T.BufferAttribute(a, 4));
  return new T.Mesh(g, mat);
}

function waveShader(modes: typeof longModes, coordinates: string) {
  return `
const float waterDepth=${depth};
const float bathWidth=${poolWidth};
const float bedWidth=${bedWidth};
const float etaWater=${1 / waterIndex};
// Exit times to the two banks ahead of the ray. Dividing by signed
// components plus epsilon can reverse a nearly parallel ray. A negative
// path length would amplify radiance exponentially instead of absorbing it.
vec2 bankDistances(vec2 local,vec2 extent,vec2 dir){
  vec2 gaps=max(vec2(0.),extent-sign(dir)*local);
  vec2 times=gaps/max(abs(dir),vec2(1.e-8));
  return mix(vec2(1.e8),times,greaterThan(abs(dir),vec2(1.e-8)));
}
vec3 standing(vec2 uv,vec2 k,float coefficient){
  vec2 c=cos(uv*k),s=sin(uv*k);
  return vec3(k.x*s.x*c.y,c.x*c.y,k.y*c.x*s.y)*coefficient;
}
vec3 elevation(vec2 at){
  ${coordinates}
  vec3 water=vec3(0.);
  ${modes.map(({ x, z, amplitude, omega, phase }) => `water+=standing(q,vec2(${x},${z}),${amplitude}*cos(seconds*${omega}+side*${phase}));`).join('\n  ')}
  return water;
}
`;
}
export const longWaves = waveShader(
  longModes,
  `
  vec2 halfBasin=vec2(4.35,7.56);
  vec2 local=at-vec2(32.,-44.5);
  vec2 q=local-sign(local)*vec2(6.6,18.)+halfBasin;
  float side=sign(local.x)*(1.43+.4*sign(local.y));
`,
);
export const waves =
  waveShader(
    modes,
    `
  vec2 q=at-vec2(sign(at.x)*(at.y<0.?2.96:4.75),sign(at.y)*8.5)+vec2(1.08,6.04);
  float side=sign(at.x);
`,
  ) +
  `
vec2 atlasPoint(vec2 q,float side){
  float low=side*2.96-1.08;
  return vec2((side>0.?bedWidth:0.)+.04+waterDepth+(q.x-low),q.y+7.5+bedWidth)/(2.*bedWidth);
}
`;

export const skin = `
float filmThickness(vec2 r,vec2 ripple){
  vec2 drift=r+vec2(.013,.027)*seconds;
  return clamp(210.+430.*noise(drift*.81+ripple*.18)+127.*noise(drift*2.7),0.,560.);
}
`;
const vertex = `
uniform float seconds;
varying vec3 surfacePoint;
${waves}
void main(){
  vec2 entry=position.xz;
  float side=sign(entry.x);
  vec3 wave=elevation(entry);
  vec3 normal=normalize(vec3(wave.x,1.,wave.z));
  vec3 dir=refract(normalize(vec3(-.62,-1.,0.)),normal,etaWater);
  float low=side*2.96-1.08;
  float bedT=-(waterDepth+wave.y)/dir.y;
  float wallT=(low-entry.x)/dir.x;
  vec2 hit=entry+dir.xz*bedT;
  if(wallT>=0.&&wallT<bedT)hit=vec2(low-waterDepth-wave.y-dir.y*wallT,entry.y+dir.z*wallT);
  surfacePoint=vec3(entry.x,wave.y,entry.y);
  gl_Position=vec4(2.*atlasPoint(hit,side)-1.,0.,1.);
}`;

const fragment =
  glass +
  skin +
  `
varying vec3 surfacePoint;
void main(){
  vec3 a=dFdx(surfacePoint), b=dFdy(surfacePoint);
  vec3 patchNormal=cross(b,a);
  if(patchNormal.y<0.)patchNormal=-patchNormal;
  float area=length(patchNormal);
  vec3 normal=patchNormal/max(.000000001,area);
  float flux=irradiance(surfacePoint,normal,1.);
  // On the sunward side the raised coping casts a narrow penumbra
  // across the water. Resolve the 0.53 degree solar width at the lip.
  float gap=sign(surfacePoint.x)*2.96+1.08-surfacePoint.x;
  float height=.15-surfacePoint.y;
  float halfShadow=.00641*height;
  flux*=smoothstep(-halfShadow,halfShadow,gap-.62*height);
  // Surface area per square metre of bed. Both triangle orientations
  // contribute, so multiple folds add rather than erasing each other.
  float gain=area*${(mapSize / (2 * bedWidth)) ** 2};
  float cosine=clamp(dot(normal,toSun),0.,1.);
  float thickness=filmThickness(surfacePoint.xz,normal.xz);
  vec3 transmission=1.-coating(cosine,thickness);
  gl_FragColor=vec4(min(28.,gain)*flux*transmission,1.);
}`;

export function causticMap(uniforms: Record<string, T.IUniform>, optics: string) {
  const target = new T.WebGLRenderTarget(mapSize, mapSize, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: optics + fragment,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  // Restrict the incident mesh to the part reached by the travelling iris.
  for (const side of [-1, 1]) {
    const geometry = new T.PlaneGeometry(1.36, 4.96, 184, 640).rotateX(-Math.PI / 2);
    geometry.translate(side * 2.56, 0, centreZ);
    const patch = new T.Mesh(geometry, material);
    patch.frustumCulled = false;
    scene.add(patch);
  }
  return {
    texture: target.texture,
    draw(renderer: T.WebGLRenderer) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
  };
}
