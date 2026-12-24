import { stroke } from './drive.ts';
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
  const output: { ray: T.Vector2; covariance: T.Vector3 }[] = [];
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
      // Each representative stands for a patch of sky. Preserve the
      // second moments of the incoming slopes, including the covariance
      // along the two curved limbs of the crescent.
      const ray = direction(sample.u, sample.v);
      const covariance = new T.Vector3();
      for (const point of group) {
        const { x, y } = direction(point.u, point.v).sub(ray);
        covariance.x += point.weight * x * x;
        covariance.y += point.weight * x * y;
        covariance.z += point.weight * y * y;
      }
      output.push({ ray, covariance: covariance.divideScalar(w) });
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
export const solarCells = solarSamples();
export const sunlight = solarCells.map((cell) => cell.ray);

// The derivative of smoothstep(-r,r,x) is a normalized symmetric
// kernel with variance r²/5. Match it to the cell along the edge normal.
// Both beam legs keep the same patch of sky.
export const cellOptics = `
const vec3 covariance[32]=vec3[32](${solarCells
  .map(
    (c) =>
      'vec3(' +
      c.covariance
        .toArray()
        .map((n) => n.toExponential(8))
        .join(',') +
      ')',
  )
  .join(',')});
float solarWidth(int i,vec2 normal){
  vec3 c=covariance[i];
  return sqrt(max(1.e-14,5.*dot(c,vec3(normal.x*normal.x,2.*normal.x*normal.y,normal.y*normal.y))));
}
float edgeCoverage(float distanceToEdge,float span){
  float r=max(.00001,span);
  return 1.-smoothstep(-r,r,distanceToEdge);
}
float rectCoverage(vec2 offset,vec2 extent,float height,int i){
  vec2 d=abs(offset)-extent;
  vec2 r=max(vec2(.00001),abs(height)*sqrt(5.*covariance[i].xz));
  vec2 openPart=1.-smoothstep(-r,r,d);
  return openPart.x*openPart.y;
}
`;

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
  return stroke(t - start, 1, stop - start, (stop - start) * 0.1);
}
export function plateAt(t: number) {
  // A small stop stays open while the trunnions turn. The beam is
  // extinguished only for the change of optics behind the iris.
  const fraction = witnessRadius / optics.radius;
  return {
    close: (1 - fraction) * bladeTravel(t, 1.3, 6.6) + fraction * bladeTravel(t, 12.9, 13.8),
    turn: stroke(t - 6.3, 1, 6.6, 0.96),
    holes: bladeTravel(t, 13.9, 16.3),
    lens: stroke(t - 16.9, 1, 3.55, 0.46),
  };
}
// A reversible camshaft drives the entire changeover. Run to a
// detent before accepting another stroke so the carriage can never
// reverse under load. A sustained footfall requests just one change.
export const changeover = 21.75;
export function homecoming() {
  let time = 0,
    direction = 0;
  let automatic = true,
    down = false;
  return (dt: number, arrived: boolean, aligned: boolean, onStone = false, drawWater = false) => {
    const press = onStone && !down;
    down = onStone;
    const manual = !drawWater && press && aligned && direction === 0;
    // The reservoir valve holds a call for daylight until the open
    // detent. A change already underway always runs to the next stop.
    if (drawWater && aligned && direction === 0 && time > 0) {
      direction = -1;
    } else if (manual) {
      direction = time === 0 ? 1 : -1;
      automatic = false;
    } else if (!drawWater && automatic && arrived && aligned) {
      direction = 1;
      automatic = false;
    }
    const last = time;
    const forward = direction > 0;
    time = T.MathUtils.clamp(time + direction * dt, 0, changeover);
    if (time === 0 || time === changeover) direction = 0;
    const passes = (a: number, b: number) => (forward ? last < a && time >= a : last > b && time <= b);
    return {
      ...plateAt(time),
      daylight: time === 0 && aligned,
      manual,
      shutter: passes(1.3, 20.45),
      movement: passes(6.3, 12.9),
      lock: passes(12.9, 6.3),
      uncap: passes(16.9, 1.3),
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
