import { bathX, frontBathX, frontWidth, poolWidth, poolLength } from './wake.ts';
import { roofPaths } from './roofPaths.ts';
import * as T from 'three';
import { tilt } from './sun.ts';
import { well } from './oculus.ts';

// Slanted columns labelled by their intercept on the floor. Sample at
// the centres of the air layers and store the integral on their faces,
// so the two legs agree exactly where a ray meets the mirror.
export const columnStep = 0.25;
export function lightColumns(mist: Uint8Array, w: number, h: number, d: number) {
  const width = 29;
  const data = new Uint8Array(width * width * (h + 1) * 4);
  const texture = new T.Data3DTexture(data, width, h + 1, width);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  const mid = (width - 1) / 2;
  const dy = well.y / h;
  function density(x: number, layer: number, z: number) {
    const u = (x / 30 + 0.5) * w - 0.5;
    const v = (z / 38 + 0.5) * d - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v);
    const a = 2 * (i + w * (layer + h * j)) + 1,
      b = a + 2 * w * h;
    return T.MathUtils.lerp(
      T.MathUtils.lerp(mist[a]!, mist[a + 2]!, u - i),
      T.MathUtils.lerp(mist[b]!, mist[b + 2]!, u - i),
      v - j,
    );
  }
  function update() {
    const stride = 4 * width;
    for (let k = 0; k < width; k++) {
      const z = well.z + (k - mid) * columnStep;
      for (let i = 0; i < width; i++) {
        const x = (i - mid) * columnStep;
        const base = 4 * i + stride * (h + 1) * k;
        let sum = 0;
        for (let j = h; j >= 0; j--) {
          const index = base + j * stride;
          data[index] = data[index + 1]!;
          data[index + 1] = Math.round(sum / (2 * h));
          if (j > 0) sum += density(x + tilt * (j - 0.5) * dy, j - 1, z);
        }
        for (let j = 0; j <= h; j++) {
          const index = base + j * stride;
          data[index + 2] = data[index + 3]!;
          data[index + 3] = Math.round(sum / (2 * h));
          if (j < h) sum += density(x - tilt * (j + 0.5) * dy, j, z);
        }
      }
    }
    texture.needsUpdate = true;
  }
  return { texture, update };
}

// The two reservoirs are near-saturated 29 °C air over the baths and
// 9 °C air at 92% RH at the roof. Transport their mixing fraction.
// The table solves saturation adjustment with latent heating at 1 atm.
function humidity(t: number, rh = 1) {
  const e = rh * 6.112 * Math.exp((17.67 * t) / (t + 243.5));
  return (0.622 * e) / (1013 - e);
}
export function condensate(mix: number, heat = 0) {
  const water = humidity(9, 0.92) * (1 - mix) + humidity(29) * mix;
  const t = 9 + 20 * mix + heat;
  if (water <= humidity(t)) return 0;
  let lo = 0,
    hi = water;
  for (let i = 0; i < 16; i++) {
    const liquid = 0.5 * (lo + hi);
    if (water - liquid > humidity(t + 2480 * liquid)) lo = liquid;
    else hi = liquid;
  }
  return 0.5 * (lo + hi);
}

// A thermostated mirror bed supplies sensible heat to prevent dewing.
// Approximate the steady temperature excess in the rising boundary
// layer. The mixing ratio is unchanged, so the same saturation solve
// determines whether a given parcel still carries droplets.
export function mirrorHeat(x: number, y: number, z: number) {
  const offset = Math.max(0, Math.hypot(x, z - well.z) - well.mirror);
  return 4.5 * Math.exp(-y / 0.88 - (offset / (0.46 + y * 0.3)) ** 2);
}

// Two independent volumes. The spectrum vault has a broader span,
// a higher roof and its pools are offset from the architectural centre.
export function circulation(vault = false) {
  const w = vault ? 54 : 60,
    h = 30,
    d = 76,
    plane = w * h,
    n = plane * d;
  const dx = vault ? 40 / w : 0.5,
    dy = (vault ? 22 : 15) / h,
    dz = vault ? 0.75 : 0.5;
  const height = h * dy;
  let current = new Float32Array(n),
    next = new Float32Array(n);
  const vx = new Float32Array(n),
    vy = new Float32Array(n),
    vz = new Float32Array(n);
  const source = new Uint8Array(n),
    mist = new Uint8Array(2 * n);
  const heat = new Uint16Array(n);
  const lut = Uint8Array.from({ length: 1025 * (vault ? 1 : 33) }, (_, i) =>
    Math.min(255, Math.round(condensate((i % 1025) / 1024, Math.floor(i / 1025) / 8) * 390000)),
  );
  // Prescribed overturning cells entrain the cold roof return.
  for (let i = 0; i < n; i++) {
    const x = ((i % w) + 0.5 - w / 2) * dx + (vault ? 4 : 0);
    const y = ((Math.floor(i / w) % h) + 0.5) * dy;
    const z = (Math.floor(i / plane) + 0.5 - d / 2) * dz;
    const center = vault ? 6.6 : z < 0 ? bathX : frontBathX;
    const pool = vault
      ? Math.abs(Math.abs(x) - center) < 4.28 && Math.abs(Math.abs(z) - 18) < 7.49
      : Math.abs(Math.abs(x) - center) < (z < 0 ? poolWidth : frontWidth) / 2 &&
        Math.abs(Math.abs(z) - 8.5) < poolLength / 2;
    if (pool && y < dy) source[i] = !vault && x < 0 && z > 0 ? 2 : 1;
    const degrees = vault || source[i] ? 0 : mirrorHeat(x, y, z);
    heat[i] = Math.min(32, Math.round(8 * degrees)) * 1025;
    const phase = (Math.PI * (Math.abs(x) - center)) / (vault ? 9 : 6);
    vx[i] =
      0.46 * Math.sign(x) * Math.sin(phase) * Math.cos((Math.PI * y) / height) + 0.09 * Math.sin(z * 1.7 + y);
    vy[i] = -0.042 * degrees - 0.83 * Math.cos(phase) * Math.sin((Math.PI * y) / height);
    vz[i] = 0.17 * Math.sin(x * 1.4 + y * 0.8) + (0.13 * z) / (d * dz);
    current[i] = 0.24 * Math.exp(-y / 10) * (1 + 0.4 * Math.cos(phase));
  }
  const texture = new T.Data3DTexture(mist, w, h, d);
  const columns = (vault ? roofPaths : lightColumns)(mist, w, h, d);
  texture.format = T.RGFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.unpackAlignment = 1;
  const warmup = 40;
  // Warm humid air vents through the perforated bed before flooding.
  // As the water rises, there is less entrainment below the rim.
  let inlet = vault ? 0.93 : 0.88,
    western = inlet;
  let tick = 0;
  // Write into a separate volume. Spread the transport sweep over the
  // frames in one 200 ms interval, exposing only completed time slices.
  let cursor = 0;
  function advance(until = n) {
    const wave = Math.sin((tick + 1) * 0.044) * 0.08;
    for (let i = cursor; i < until; i++) {
      const x = i % w,
        y = Math.floor(i / w) % h,
        z = Math.floor(i / plane);
      if (source[i]) {
        next[i] = source[i] === 2 ? western : inlet;
        continue;
      }
      if (y === h - 1 || x === 0 || x === w - 1 || z === 0 || z === d - 1) {
        next[i] = 0;
        continue;
      }
      // Backtrace over 0.2 s using the cell spacing on each axis. Warmer parcels rise.
      const ax = vx[i]! + wave,
        ay = vy[i]! - 0.52 * current[i]!,
        az = vz[i]! - wave;
      const ix = ax < 0 ? -1 : 1,
        iy = ay < 0 ? (y === 0 ? 0 : -w) : y === h - 1 ? 0 : w,
        iz = az < 0 ? -plane : plane;
      const fx = (Math.abs(ax) * 0.2) / dx,
        fy = (Math.abs(ay) * 0.2) / dy,
        fz = (Math.abs(az) * 0.2) / dz;
      const j = i + iy,
        k = i + iz,
        l = j + iz;
      const a = current[i]! * (1 - fx) + current[i + ix]! * fx;
      const b = current[j]! * (1 - fx) + current[j + ix]! * fx;
      const c = current[k]! * (1 - fx) + current[k + ix]! * fx;
      const e = current[l]! * (1 - fx) + current[l + ix]! * fx;
      next[i] = ((a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + e * fy) * fz) * 0.998;
    }
    if (until < n) {
      cursor = until;
      return;
    }
    tick++;
    cursor = 0;
    [current, next] = [next, current];
    // Put the two successive states in one filtered volume so the shader
    // can interpolate the mist continuously between transport steps.
    for (let i = 0; i < n; i++) {
      mist[2 * i] = mist[2 * i + 1]!;
      mist[2 * i + 1] = lut[heat[i]! + Math.round(current[i]! * 1024)]!;
    }
    texture.needsUpdate = true;
    // Both samples needed for the first interpolation must be ready.
    if (tick >= warmup - 1) columns.update();
  }
  for (let i = 0; i < warmup; i++) advance();
  let elapsed = 0;
  return {
    texture,
    columns: columns.texture,
    update(dt: number, filled = 1, returnFill = filled) {
      if (!vault) {
        inlet = 0.88 + 0.05 * filled;
        western = 0.88 + 0.05 * returnFill;
      }
      elapsed += dt;
      while (elapsed >= 0.2) {
        advance();
        elapsed -= 0.2;
      }
      advance(Math.floor((n * elapsed) / 0.2));
      return elapsed / 0.2;
    },
  };
}
