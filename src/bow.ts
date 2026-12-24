import * as T from 'three';
import { observer } from './grating.ts';

// Daimon & Masumura, distilled water at 20 C. Wavelength in nanometres.
export function indexOfWater(nm: number) {
  const u = (nm * 0.001) ** 2;
  return Math.sqrt(
    1 +
      (0.5684027565 * u) / (u - 0.005101829712) +
      (0.1726177391 * u) / (u - 0.01821153936) +
      (0.02086189578 * u) / (u - 0.02620722293) +
      (0.1130748688 * u) / (u - 10.69792721),
  );
}

// Spherical drop, one or two internal reflections. Impact parameters are
// distributed uniformly in projected area. Keep both polarizations until
// after the two transmission factors and all internal reflections.
export function deflection(n: number, b: number, order: 1 | 2 = 1) {
  const i = Math.asin(b),
    r = Math.asin(b / n);
  const a = Math.cos(i),
    c = Math.cos(r);
  const s = ((a - n * c) / (a + n * c)) ** 2,
    p = ((n * a - c) / (n * a + c)) ** 2;
  // Angular distance from the antisolar direction. The stationary
  // point changes from a maximum to a minimum at the second order.
  const angle = order === 1 ? 4 * r - 2 * i : Math.PI + 2 * i - 6 * r;
  const power = 0.5 * (s ** order * (1 - s) ** 2 + p ** order * (1 - p) ** 2);
  return { angle, power };
}
export function outerAngle(nm: number) {
  const n = indexOfWater(nm);
  return deflection(n, Math.sqrt((4 - n * n) / 3)).angle;
}

export function innerAngle(nm: number) {
  const n = indexOfWater(nm);
  return deflection(n, Math.sqrt((9 - n * n) / 8), 2).angle;
}

export const bins = 4096;
export const angularLimit = Math.PI;
export function dropDensity() {
  const raw = new Float64Array(bins * 3);
  const sum = new T.Vector3();
  const rays = 8192;
  for (let nm = 380; nm <= 740; nm += 3) {
    const white = ((550 / nm) ** 5 * Math.expm1(2492 / 550)) / Math.expm1(2492 / nm);
    const rgb = observer(nm).multiplyScalar(white);
    sum.add(rgb);
    const n = indexOfWater(nm);
    for (let i = 0; i < rays; i++) {
      const b = Math.sqrt((i + 0.5) / rays);
      for (const order of [1, 2] as const) {
        const { angle, power } = deflection(n, b, order);
        const index = Math.floor((angle / angularLimit) * bins);
        if (index < 0 || index >= bins) continue;
        const flux = power / Math.max(0.0005, Math.sin(angle));
        raw[index * 3]! += flux * rgb.x;
        raw[index * 3 + 1]! += flux * rgb.y;
        raw[index * 3 + 2]! += flux * rgb.z;
      }
    }
  }
  // Smooth the ray-density singularity over the angular response
  // of a population of drops. The solar disc is sampled separately.
  const blur = (0.0021 * bins) / angularLimit;
  const output = new Float32Array(bins * 4);
  for (let i = 0; i < bins; i++) {
    const col = new T.Vector3();
    let w = 0;
    for (let j = -20; j <= 20; j++) {
      if (i + j < 0 || i + j >= bins) continue;
      const weight = Math.exp(-0.5 * (j / blur) ** 2);
      w += weight;
      const k = (i + j) * 3;
      col.x += raw[k]! * weight;
      col.y += raw[k + 1]! * weight;
      col.z += raw[k + 2]! * weight;
    }
    col.divide(sum).multiplyScalar(bins / (angularLimit * 2 * Math.PI * w * rays));
    col.toArray(output, 4 * i);
  }
  return output;
}
export function rainbow() {
  const image = new T.DataTexture(dropDensity(), bins, 1, T.RGBAFormat, T.FloatType);
  image.needsUpdate = true;
  return image;
}
