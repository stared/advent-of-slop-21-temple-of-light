import * as T from 'three';

export const depth = 0.66;
export const poolWidth = 2.16;
export const poolLength = 12.08;
// The wider, still pools straddle the reflection of the analyzer
// as seen from the central walk. Only the north-west bath has a paddle.
export const frontWidth = 4.16;
export const frontBathX = 4.3;
export const bathX = 2.96;
export const bathZ = -8.5;
export const centreZ = -7.5;
// Shared receiver plane for the still-water inverse path and the
// moving-water caustic atlas. The west side sees the same ground face.
export const groundGlass = {
  x: -6.94,
  base: 5.74,
  top: 7.77,
  halfWidth: 2.39,
  reflectance: 0.42,
  transmission: 0.46,
};
export const coping = { width: 0.12, top: 0.149 };
export const westBank = -bathX - poolWidth / 2;
export const paddle = {
  width: 0.084,
  length: 1.34,
  stroke: 0.025,
  x: westBank - 0.65,
  z: centreZ,
  tread: 0.98,
};

// Linear gravity–capillary modes with no flow through the four walls.
// Integrals of the plunger footprint against cos(mπx/W) cos(nπz/L).
// The constant mode is the displaced volume divided by the plan area.
const nx = 56,
  nz = 48;
const dx = 240,
  dz = 144;
const sinc = (q: number) => (q === 0 ? 1 : Math.sin(q) / q);
export const modes = Array.from({ length: nx * nz }, (_, i) => {
  const x = ((i % nx) * Math.PI) / poolWidth;
  const z = (Math.floor(i / nx) * Math.PI) / poolLength;
  const k = Math.hypot(x, z);
  const omega = Math.sqrt((9.81 * k + 7.2e-5 * k ** 3) * Math.tanh(k * depth));
  const across = (((x ? 2 : 1) * paddle.width) / poolWidth) * sinc(x * paddle.width);
  const along =
    (((z ? 2 : 1) * paddle.length) / poolLength) *
    sinc((z * paddle.length) / 2) *
    Math.cos(z * (paddle.z - bathZ + poolLength / 2));
  // Smooth the finite edge of the shoe. Wall and bottom losses are
  // phenomenological; volume itself never decays.
  const coupling = across * along * Math.exp(-0.5 * (k * 0.008) ** 2);
  const loss = k === 0 ? 0 : 0.25 + 0.000011 * k * k;
  return { x, z, omega, coupling, loss };
});

function basis(count: number, grid: number, size: number) {
  const cosine = new Float32Array(count * (grid + 1));
  const slope = new Float32Array(cosine.length);
  for (let i = 0; i <= grid; i++) {
    for (let k = 0; k < count; k++) {
      const arg = (k * Math.PI * i) / grid;
      cosine[i * count + k] = Math.cos(arg);
      slope[i * count + k] = (Math.sin(arg) * k * Math.PI) / size;
    }
  }
  return { cosine, slope };
}
const width = basis(nx, dx, poolWidth);
const length = basis(nz, dz, poolLength);

// Solve at a fixed rate, independent of RAF. Each increment of displaced
// volume gives a signed impulse to the height field, including on release.
const hz = 120;
const advance = modes.map(({ omega, loss }) => {
  const decay = Math.exp(-loss / hz);
  return [decay * Math.cos(omega / hz), decay * Math.sin(omega / hz)] as const;
});

export function wavemaker() {
  const real = new Float64Array(modes.length),
    imag = real.slice();
  const row = new Float32Array(nx),
    along = row.slice();
  const data = new Float32Array((dx + 1) * (dz + 1) * 4);
  const texture = new T.DataTexture(data, dx + 1, dz + 1, T.RGBAFormat, T.FloatType);
  // GLSL interpolates the four floats explicitly. Float linear filtering
  // is optional in WebGL 2 and a nearest gradient would facet the caustic.
  texture.needsUpdate = true;

  let displacement = 0,
    speed = 0,
    clock = 0;
  let active = false;
  function tick(target: number) {
    if (!active && target === displacement) return;
    // Critically damped linkage with a finite travel time.
    const delta = displacement - target;
    const rate = 33;
    const v = speed + rate * delta;
    const decay = Math.exp(-rate / hz);
    let next = target + (delta + v / hz) * decay;
    speed = (speed - (rate * v) / hz) * decay;
    if (Math.abs(next - target) < 1e-8 && Math.abs(speed) < 1e-6) {
      next = target;
      speed = 0;
    }
    const change = next - displacement;
    displacement = next;
    real[0] = modes[0]!.coupling * displacement;
    let power = 0;
    for (let i = 1; i < real.length; i++) {
      const [c, s] = advance[i]!;
      const a = real[i]!,
        b = imag[i]!;
      const impulse = modes[i]!.coupling * change * 0.5;
      const r = c * (a + impulse) - s * b + impulse;
      const j = s * (a + impulse) + c * b;
      real[i] = r;
      imag[i] = j;
      power += r * r + j * j;
    }
    active = next !== target || power > 1e-12;
    if (!active) {
      real.fill(0, 1);
      imag.fill(0);
    }
  }
  function step(dt: number, pressed: boolean) {
    clock += dt * hz;
    while (clock >= 1 - 1e-9) {
      tick(pressed ? paddle.stroke : 0);
      clock -= 1;
    }
    return displacement;
  }
  // Two separable cosine transforms and their analytic derivatives.
  // Both the camera and the light transport consume this same grid.
  function update() {
    if (!active) return;
    for (let v = 0; v <= dz; v++) {
      row.fill(0);
      along.fill(0);
      for (let n = 0; n < nz; n++) {
        const c = length.cosine[v * nz + n]!,
          s = length.slope[v * nz + n]!;
        for (let m = 0; m < nx; m++) {
          const a = real[n * nx + m]!;
          row[m] = row[m]! + a * c;
          along[m] = along[m]! + a * s;
        }
      }
      for (let u = 0; u <= dx; u++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let m = 0; m < nx; m++) {
          const w = u * nx + m;
          const c = width.cosine[w]!;
          x += row[m]! * width.slope[w]!;
          y += row[m]! * c;
          z += along[m]! * c;
        }
        const index = 4 * (v * (dx + 1) + u);
        data[index] = x;
        data[index + 1] = y;
        data[index + 2] = z;
      }
    }
    texture.needsUpdate = true;
  }
  function sample(u: number, v: number) {
    const normal = new T.Vector3();
    for (let i = 0; i < modes.length; i++) {
      const { x, z } = modes[i]!;
      const a = x * u,
        b = z * v;
      const amplitude = real[i]!;
      normal.x += x * Math.sin(a) * Math.cos(b) * amplitude;
      normal.z += z * Math.cos(a) * Math.sin(b) * amplitude;
      normal.y += Math.cos(a) * Math.cos(b) * amplitude;
    }
    return normal;
  }
  return {
    step,
    update,
    sample,
    texture,
    get active() {
      return active;
    },
    get mean() {
      return real[0]!;
    },
  };
}
