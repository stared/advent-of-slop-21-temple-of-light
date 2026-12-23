import * as T from 'three';
import { solarRadius, tilt, count } from './sun.ts';

// One sky throughout the walk. Hold the ephemeris at a partial eclipse,
// like the fixed altitude and azimuth used to align the three roof wells.
// Coordinates are angular offsets along (1,-tilt,0) and (0,0,1), in solar radii.
export const moon = { u: -0.53, v: 0.29, radius: 1.014 };
export const tangent = Math.tan(solarRadius);
export const obliquity = Math.hypot(1, tilt);
export const solarSurface = (u: number, v: number) =>
  u * u + v * v <= 1 && Math.hypot(u - moon.u, v - moon.v) > moon.radius;
export function direction(u: number, v: number) {
  const x = u * tangent;
  return new T.Vector2((tilt + x) / (1 - tilt * x), (v * tangent * obliquity) / (1 - tilt * x));
}

// Quadrature on just the luminous part of the solar disc. Subdivide by
// equal energy, splitting along the longest dimension of each region.
function solarSamples() {
  const rays: { u: number; v: number; weight: number }[] = [];
  for (let i = 0; i < 200; i++)
    for (let j = 0; j < 200; j++) {
      const u = (i - 99.5) / 100,
        v = (j - 99.5) / 100;
      if (!solarSurface(u, v)) continue;
      const mu = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      rays.push({ u, v, weight: 0.4 + 0.6 * mu });
    }
  const output: T.Vector2[] = [];
  function divide(group: typeof rays, n: number) {
    let u = 0,
      v = 0,
      w = 0,
      minX = 1,
      maxX = -1,
      minY = 1,
      maxY = -1;
    for (const point of group) {
      u += point.u * point.weight;
      v += point.v * point.weight;
      w += point.weight;
      minX = Math.min(minX, point.u);
      maxX = Math.max(maxX, point.u);
      minY = Math.min(minY, point.v);
      maxY = Math.max(maxY, point.v);
    }
    if (n === 1) {
      let nearest = Infinity,
        sample = group[0]!;
      for (const point of group) {
        const d = (point.u - u / w) ** 2 + (point.v - v / w) ** 2;
        if (d < nearest) {
          nearest = d;
          sample = point;
        }
      }
      output.push(direction(sample.u, sample.v));
      return;
    }
    const axis = maxX - minX > maxY - minY ? 'u' : 'v';
    group.sort((a, b) => a[axis] - b[axis]);
    let half = 0,
      index = 0;
    while (half < w * 0.5) half += group[index++]!.weight;
    divide(group.slice(0, index), n / 2);
    divide(group.slice(index), n / 2);
  }
  divide(rays, count);
  // Decouple adjacent samples from the atlas rows, the scattering
  // march and the width coordinate of the long diffraction grating.
  return Array.from({ length: count }, (_, i) => output[(i * 13) % count]!);
}
export const sunlight = solarSamples();

// An afocal Galilean relay above the ceiling. At the second lens,
// incident slope b becomes M*b and the pupil diameter is divided by M.
// The exit pupil is virtual and lies just above the lens.
export const optics = {
  objective: 0.82,
  positive: 3.36,
  negative: -0.3,
  height: 15,
  radius: 2.77,
  blades: 12,
  z: -7.5,
  axisY: 11.2,
  skin: 0.14,
  halfSize: 2.55,
  perforation: 0.011,
  spacing: 0.292,
};
export const magnification = -optics.positive / optics.negative;
export const pupilOffset = (optics.positive + optics.negative) / magnification;
export const pivot = new T.Vector3(-tilt * optics.axisY, optics.axisY, optics.z);
export const pupil = new T.Vector3(tilt * optics.height, optics.height, optics.z).addScaledVector(
  new T.Vector3(tilt, 1, 0),
  pupilOffset / obliquity,
);
// The five smaller bores and the long slot share a plate. Leave the
// east edge clear of the wall even at the high face of the roof.
export const pilot = { middle: 0.928, pitch: 0.068, radius: 0.0034 };
export const imageDistance = pupilOffset + (optics.height + optics.axisY) * obliquity - optics.skin;
export const inclination = Math.PI / 2 + Math.atan(tilt);
// Both faces meet the chief ray head-on. A half-turn exchanges the
// fluted collector and the projection ground without moving the pivot.
export const collector = inclination - Math.PI;
export const screenAngle = (turn: number) => collector + Math.PI * turn;
export function heliographRay(u: number, v: number, dx = 0, dz = 0) {
  const k = new T.Vector3(-tilt, -1, 0).normalize(),
    horizontal = new T.Vector3(1, -tilt, 0).normalize();
  const exit = pupil.clone().addScaledVector(horizontal, dx);
  exit.z += dz;
  const dir = k.clone().addScaledVector(horizontal, -magnification * tangent * u);
  dir.z -= magnification * tangent * v;
  const hit = exit.clone().addScaledVector(dir, -exit.y / dir.y);
  dir.y *= -1;
  k.y *= -1;
  const screen = pivot.clone().addScaledVector(k, -optics.skin);
  const position = hit.clone().addScaledVector(dir, screen.sub(hit).dot(k) / dir.dot(k));
  return { hit, position };
}

const ease = T.MathUtils.smootherstep;
export const witnessRadius = 0.286;

// Fraction of a coaxial disc inside the straight blades. When only
// the corners protrude, the excluded circular caps are disjoint.
export function stopFraction(radius: number, apothem: number) {
  if (apothem <= 0) return 0;
  if (apothem >= radius) return 1;
  const half = Math.PI / optics.blades;
  const q = apothem / radius;
  if (q <= Math.cos(half)) return (q * q * Math.tan(half)) / half;
  return 1 - (Math.acos(q) - q * Math.sqrt(1 - q * q)) / half;
}

// Constant feed between short run-in and run-out ramps.
function bladeTravel(t: number, start: number, stop: number) {
  const f = T.MathUtils.clamp((t - start) / (stop - start), 0, 1);
  const a = 0.1;
  if (f < a) return (f * f) / (2 * a * (1 - a));
  if (f > 1 - a) return 1 - (1 - f) ** 2 / (2 * a * (1 - a));
  return (f - a / 2) / (1 - a);
}
export function plateAt(t: number) {
  // A small stop stays open while the trunnions turn. The beam is
  // extinguished only for the change of optics behind the iris.
  const fraction = witnessRadius / optics.radius;
  return {
    close: (1 - fraction) * bladeTravel(t, 1.3, 6.6) + fraction * bladeTravel(t, 12.9, 13.8),
    turn: ease(t, 6.3, 12.9),
    holes: bladeTravel(t, 13.9, 16.3),
    lens: ease(t, 16.9, 20.45),
  };
}
export function homecoming() {
  let time = -1;
  return (dt: number, arrived: boolean, aligned: boolean) => {
    if (time < 0 && arrived && aligned) time = 0;
    const last = time;
    if (time >= 0) time += dt;
    const crosses = (t: number) => last < t && time >= t;
    return {
      ...plateAt(time),
      shutter: crosses(1.3),
      movement: crosses(6.3),
      lock: crosses(12.9),
      uncap: crosses(16.9),
    };
  };
}

// A summed-area table of the limb-darkened crescent. Four bilinear reads
// integrate any rectangle on the sky, including both edges at a corner.
// Packing as two bytes keeps interpolation available across WebGL devices.
export const resolution = 256;
export function skyIntegral() {
  const n = resolution;
  const data = new Float64Array((n + 1) * (n + 1));
  for (let j = 1; j <= n; j++) {
    let row = 0;
    for (let i = 1; i <= n; i++) {
      const u = ((i - 0.5) * 2) / n - 1,
        v = ((j - 0.5) * 2) / n - 1;
      if (solarSurface(u, v)) row += 0.4 + 0.6 * Math.sqrt(1 - u * u - v * v);
      data[j * (n + 1) + i] = row + data[(j - 1) * (n + 1) + i]!;
    }
  }
  const flux = data[data.length - 1]!;
  const bytes = new Uint8Array(data.length * 2);
  for (let i = 0; i < data.length; i++) {
    const a = Math.round((65535 * data[i]!) / flux);
    bytes[i * 2] = a >> 8;
    bytes[i * 2 + 1] = a & 255;
  }
  return { bytes, flux: (flux * 4) / (Math.PI * n * n) };
}
export function solarTable() {
  const image = new T.DataTexture(skyIntegral().bytes, resolution + 1, resolution + 1, T.RGFormat);
  image.magFilter = image.minFilter = T.LinearFilter;
  image.needsUpdate = true;
  return image;
}
