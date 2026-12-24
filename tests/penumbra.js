// Run at tests/penumbra.html under pnpm dev. Measure linear irradiance
// in the production shaders before exposure, texture or display filtering.
import * as T from 'three';
import { solarBed } from '../src/light.ts';
import { sunlight, solarSurface, direction } from '../src/eclipse.ts';
import { well } from '../src/oculus.ts';
import { depth, coping, bathX, poolWidth } from '../src/wake.ts';
import { absorption } from '../src/basin.ts';
import { waterIndex } from '../src/jet.ts';

const count = 1024;
const bank = bathX - poolWidth / 2;
const rows = [
  { name: 'walk', span: 0.004 },
  { name: 'dry', span: 0.016, h: 0 },
  { name: 'half', span: 0.016, h: depth / 2 },
  { name: 'full', span: 0.016, h: depth },
  { name: 'roof', span: 0.26, h: 0 },
];
function cutoff(row, l) {
  if (row.name === 'roof') {
    const gap = well.y + depth;
    return well.x + Math.sqrt(well.radius ** 2 - (gap * l.y) ** 2) - gap * l.x;
  }
  if (row.h === undefined) return bank - coping.width - coping.top * l.x;
  // Independently refract a unit ray using Snell's law.
  const air = new T.Vector3(l.x, 1, l.y).normalize();
  const sine = Math.hypot(air.x, air.z) / waterIndex;
  const dx = air.x / (waterIndex * Math.sqrt(1 - sine * sine));
  return -bank - (coping.top + depth - row.h) * l.x - row.h * dx;
}
const renderer = new T.WebGLRenderer();
// Two identical rows keep each 2x2 derivative quad on a single surface.
const target = new T.WebGLRenderTarget(count, 2 * rows.length, { type: T.FloatType, depthBuffer: false });
const shadow = new T.DepthTexture(1, 1);
shadow.compareFunction = T.LessEqualCompare;
renderer.setRenderTarget(new T.WebGLRenderTarget(1, 1, { depthTexture: shadow }));
renderer.clear();
const centres = rows.map((row) => cutoff(row, direction(0, 0)));
const material = new T.ShaderMaterial({
  uniforms: {
    centres: { value: centres },
    spans: { value: rows.map((row) => row.span) },
    heights: { value: rows.map((row) => row.h ?? 0) },
    slopes: { value: sunlight },
    opening: { value: 1 },
    edgeZ: { value: 4 },
    eye: { value: new T.Vector3(0, 1.62, 8) },
    solarDepth: { value: shadow },
    projectionDepth: { value: shadow },
    eclipse: { value: new T.Vector4() },
  },
  vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:
    solarBed +
    `
    uniform float centres[${rows.length}], spans[${rows.length}], heights[${rows.length}];
    void main(){
      int j=int(gl_FragCoord.y)/2;
      float x=centres[j]+(gl_FragCoord.x/${count}.0-.5)*spans[j];
      vec3 up=vec3(0.,1.,0.);
      float value;
      if(j==0)value=irradiance(vec3(x,0.,focus.y),up,1.);
      else value=stoneSun(vec3(x,-waterDepth,focus.y),up,
        heights[j]-waterDepth,heights[j]>0.,0.).g;
      gl_FragColor=vec4(value);
    }`,
});
const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
quad.frustumCulled = false;
renderer.setRenderTarget(target);
renderer.render(quad, new T.OrthographicCamera());
const pixels = new Float32Array(count * rows.length * 8);
renderer.readRenderTargetPixels(target, 0, 0, count, 2 * rows.length, pixels);

// Bin the crossing of each ray, then integrate from the dark side.
const bins = rows.map(() => new Float64Array(count + 1));
const samples = 1200;
for (let i = 0; i < samples; i++)
  for (let j = 0; j < samples; j++) {
    const u = (2 * i + 1) / samples - 1,
      v = (2 * j + 1) / samples - 1;
    if (!solarSurface(u, v)) continue;
    const l = direction(u, v),
      c = 1 / Math.hypot(1, l.x, l.y);
    const weight = c * (0.4 + 0.6 * Math.sqrt(Math.max(0, 1 - u * u - v * v)));
    const n = waterIndex,
      ct = Math.sqrt(1 - (1 - c * c) / (n * n));
    const f = 0.5 * (((c - n * ct) / (c + n * ct)) ** 2 + ((n * c - ct) / (n * c + ct)) ** 2);
    rows.forEach((row, k) => {
      const x = (cutoff(row, l) - centres[k]) / row.span + 0.5;
      const bin = Math.max(0, Math.min(count, Math.round(count * x)));
      bins[k][bin] += weight * (row.h ? (1 - f) * Math.exp((-absorption[1] * row.h) / ct) : 1);
    });
  }
const report = document.querySelector('#report');
let passed = true;
rows.forEach((row, k) => {
  const raw = Array.from({ length: count }, (_, i) => pixels[4 * (2 * k * count + i)]);
  const gpu = raw.map((x) => x / raw[0]);
  const sum = bins[k].reduce((a, b) => a + b);
  let dark = 0;
  const ref = gpu.map((_, i) => 1 - (dark += bins[k][i]) / sum);
  const error = Math.max(...gpu.map((v, i) => Math.abs(v - ref[i])));
  const step = Math.max(...gpu.slice(1).map((v, i) => Math.abs(v - gpu[i])));
  function width(curve) {
    const at = (q) => curve.findIndex((v) => v <= q);
    return (1000 * row.span * (at(0.1) - at(0.9))) / count;
  }
  passed &&=
    raw[0] > 0.7 &&
    error < 0.025 &&
    step < 0.012 &&
    Math.abs(width(gpu) - width(ref)) < Math.max(0.1, width(ref) * 0.01);
  report.textContent +=
    row.name +
    ' 10–90% GPU ' +
    width(gpu).toFixed(3) +
    ' mm, reference ' +
    width(ref).toFixed(3) +
    ' mm, max error ' +
    (100 * error).toFixed(2) +
    '%, max step ' +
    (100 * step).toFixed(2) +
    '%\n';
});
report.textContent += passed ? 'PASS' : 'FAIL';
if (!passed) throw new Error(report.textContent);
