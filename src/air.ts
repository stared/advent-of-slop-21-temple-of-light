import * as T from 'three';

// The two reservoirs are near-saturated 29 °C air over the baths and
// 9 °C air at 92% RH at the roof. Transport their mixing fraction.
// The table solves saturation adjustment with latent heating at 1 atm.
function humidity(t: number, rh = 1) {
  const e = rh * 6.112 * Math.exp((17.67 * t) / (t + 243.5));
  return (0.622 * e) / (1013 - e);
}
export function condensate(mix: number) {
  const water = humidity(9, 0.92) * (1 - mix) + humidity(29) * mix;
  const t = 9 + 20 * mix;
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

// Two independent volumes. The spectrum vault has a broader span,
// a higher roof and its pools are offset from the architectural centre.
export function circulation(vault = false) {
  const w = vault ? 48 : 60,
    h = 30,
    d = 76,
    plane = w * h,
    n = plane * d;
  const dx = vault ? 0.75 : 0.5,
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
  const lut = Uint8Array.from({ length: 1025 }, (_, i) =>
    Math.min(255, Math.round(condensate(i / 1024) * 390000)),
  );
  // Prescribed overturning cells entrain the cold roof return.
  for (let i = 0; i < n; i++) {
    const x = ((i % w) + 0.5 - w / 2) * dx + (vault ? 2 : 0);
    const y = ((Math.floor(i / w) % h) + 0.5) * dy;
    const z = (Math.floor(i / plane) + 0.5 - d / 2) * dz;
    const center = vault ? 6.6 : z < 0 ? 2.96 : 4.75;
    const pool = vault
      ? Math.abs(Math.abs(x) - center) < 4.28 && Math.abs(Math.abs(z) - 18) < 7.49
      : Math.abs(Math.abs(x) - center) < 1.08 && Math.abs(Math.abs(z) - 8.5) < 6.04;
    if (pool && y < dy) source[i] = 1;
    const phase = (Math.PI * (Math.abs(x) - center)) / (vault ? 9 : 6);
    vx[i] =
      0.46 * Math.sign(x) * Math.sin(phase) * Math.cos((Math.PI * y) / height) + 0.09 * Math.sin(z * 1.7 + y);
    vy[i] = -0.83 * Math.cos(phase) * Math.sin((Math.PI * y) / height);
    vz[i] = 0.17 * Math.sin(x * 1.4 + y * 0.8) + (0.13 * z) / (d * dz);
    current[i] = 0.24 * Math.exp(-y / 10) * (1 + 0.4 * Math.cos(phase));
  }
  const texture = new T.Data3DTexture(mist, w, h, d);
  texture.format = T.RGFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.unpackAlignment = 1;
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
        next[i] = 0.93;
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
      mist[2 * i + 1] = lut[Math.round(current[i]! * 1024)]!;
    }
    texture.needsUpdate = true;
  }
  for (let i = 0; i < 40; i++) advance();
  let elapsed = 0;
  return {
    texture,
    update(dt: number) {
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
