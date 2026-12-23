import * as T from 'three';
import { court } from './courtPlan.ts';

// Annular supply under the brass edge. Air rises toward the exhaust
// around the projector. Use the axisymmetric stream function
//   psi = u r² (1-exp(-y/h)) / 2
// so (r vr, r vy) = (-dpsi/dy, dpsi/dr) and no air crosses the stone.
// A small azimuthal component circulates air without changing the flux.
const speed = 0.34,
  scale = 1.28;
export function airflow(x: number, y: number, z: number) {
  const e = Math.exp(-y / scale);
  const inward = (-0.5 * speed * e) / scale;
  const swirl = 0.078 / (1 + y * 0.12);
  return [x * inward - z * swirl, speed * (1 - e), z * inward + x * swirl] as const;
}

export function entrainment() {
  const n = 48,
    h = 56,
    step = 0.16,
    plane = n * h;
  const size = plane * n;
  const dx = 12 / n,
    dy = court.height / h;
  const data = new Uint8Array(4 * size);
  const texture = new T.Data3DTexture(data, n, h, n);
  texture.format = T.RGBAFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  const alpha = { value: 0 };
  // Semi-Lagrangian backtraces in steady airflow can be shared by
  // every update of the transported aerosol.
  const source = new Float32Array(size),
    offset = new Int32Array(size),
    weights = new Float32Array(3 * size);
  let current = new Float32Array(size),
    next = new Float32Array(size);
  const wet: number[] = [],
    moving: number[] = [];
  for (let i = 0; i < size; i++) {
    const u = i % n,
      v = Math.floor(i / n) % h,
      w = Math.floor(i / plane);
    const x = (u + 0.5) * dx - 6,
      y = (v + 0.5) * dy,
      z = (w + 0.5) * dx - 6;
    if (Math.hypot(x, z) >= court.inner - 0.12) {
      if (y < 0.45) {
        source[i] = Math.atan2(z, x);
        wet.push(i);
      }
      continue;
    }
    const [vx, vy, vz] = airflow(x, y, z);
    const a = u - (vx * step) / dx,
      b = Math.max(0, v - (vy * step) / dy),
      c = w - (vz * step) / dx;
    const j = Math.floor(a),
      k = Math.floor(b),
      l = Math.floor(c);
    offset[i] = j + n * k + plane * l;
    weights[3 * i] = a - j;
    weights[3 * i + 1] = b - k;
    weights[3 * i + 2] = c - l;
    moving.push(i);
    current[i] = 0.34 * Math.exp(-y / 11);
  }
  // Backtrace the ray to the exit pupil through the slice immediately
  // above each cell. Store the mean density along its path, in the
  // same two time slices as the local scattering density.
  const path = new Float32Array(size);
  function publish() {
    for (let v = h - 1; v >= 0; v--) {
      const rise = h - 0.5 - v;
      const ratio = Math.max(0, 1 - 1 / rise);
      for (let w = 0; w < n; w++) {
        const z = ratio * (w + 0.5 - n / 2) + n / 2 - 0.5,
          k = Math.floor(z),
          fz = z - k;
        for (let u = 0; u < n; u++) {
          const i = u + v * n + w * plane;
          let total = current[i]!;
          if (v < h - 1) {
            const x = ratio * (u + 0.5 - n / 2) + n / 2 - 0.5,
              j = Math.floor(x),
              fx = x - j;
            const a = j + (v + 1) * n + k * plane,
              b = a + plane;
            const left = path[a]! * (1 - fx) + path[a + 1]! * fx;
            const right = path[b]! * (1 - fx) + path[b + 1]! * fx;
            total += (rise - 1) * ((1 - fz) * left + fz * right);
            total /= rise;
          }
          path[i] = total;
          data[4 * i] = data[4 * i + 1]!;
          data[4 * i + 1] = Math.round(255 * current[i]!);
          data[4 * i + 2] = data[4 * i + 3]!;
          data[4 * i + 3] = Math.round(255 * total);
        }
      }
    }
    texture.needsUpdate = true;
  }
  let tick = 0;
  function advance() {
    const t = tick++ * step;
    for (const i of wet) {
      const theta = source[i]!;
      const supply = 0.51 + 0.26 * Math.cos(9 * theta - t * 0.97) + 0.2 * Math.sin(5 * theta + 0.53 * t);
      next[i] = supply * (0.72 + 0.28 * Math.sin(3 * theta - 0.55 * t));
    }
    for (const i of moving) {
      const a = offset[i]!,
        b = a + n,
        c = a + plane,
        d = c + n;
      const x = weights[3 * i]!,
        y = weights[3 * i + 1]!,
        z = weights[3 * i + 2]!;
      const ax = current[a]! * (1 - x) + current[a + 1]! * x;
      const bx = current[b]! * (1 - x) + current[b + 1]! * x;
      const cx = current[c]! * (1 - x) + current[c + 1]! * x;
      const dx = current[d]! * (1 - x) + current[d + 1]! * x;
      next[i] = 0.998 * ((ax * (1 - y) + bx * y) * (1 - z) + (cx * (1 - y) + dx * y) * z);
    }
    [current, next] = [next, current];
  }
  for (let j = 0; j < 90; j++) advance();
  publish();
  advance();
  publish();
  let elapsed = 0;
  return {
    texture,
    alpha,
    update(dt: number) {
      elapsed += dt;
      while (elapsed >= step) {
        advance();
        publish();
        elapsed -= step;
      }
      alpha.value = elapsed / step;
    },
  };
}
