import { Vector2 } from 'three';

export const waterIndex = 1.333;
export const critical = Math.asin(1 / waterIndex);
export const span = 6.9;
export const launchHeight = 0.51;
export const nozzleRadius = 0.041;
export const arches = Array.from({ length: 9 }, (_, i) => ({
  z: -53.9 - i * 0.775,
  rise: 3.58 + 2.42 * Math.sin((Math.PI * i) / 8),
  angle: (i % 2 === 0 ? 1 : -1) * (0.106 + 0.013 * i),
}));

// u is both horizontal fraction and fraction of the ballistic flight time.
// Continuity gives pi r² |v| = constant for an incompressible jet.
export function stream(rise: number) {
  const duration = Math.sqrt((8 * rise) / 9.81);
  const initial = Math.hypot(span, 4 * rise);
  function section(u: number) {
    const tangent = new Vector2(span, 4 * rise * (1 - 2 * u));
    const radius = nozzleRadius * Math.sqrt(initial / tangent.length());
    const speed = tangent.length() / duration;
    tangent.normalize();
    const normal = new Vector2(-tangent.y, tangent.x);
    const center = new Vector2(span * (u - 0.5), launchHeight + 4 * rise * u * (1 - u));
    return { center, tangent, normal, radius, speed };
  }
  function edge(u: number, side: number) {
    const { center, normal, radius } = section(u);
    return center.addScaledVector(normal, radius * side);
  }
  return { duration, section, edge };
}

export type Encounter = {
  p: Vector2;
  u: number;
  incidence: number;
  normal: Vector2;
};

// Follow a ray in the plane of the jet. Locate the first forward
// intersection with either envelope and reflect in its local tangent.
export function internalPath(rise: number, tilt: number) {
  const { section, edge } = stream(rise);
  const inlet = section(0);
  let p = inlet.center;
  const dir = inlet.tangent
    .clone()
    .multiplyScalar(Math.cos(tilt))
    .addScaledVector(inlet.normal, Math.sin(tilt));
  let u = 0;
  const path: Encounter[] = [{ p, u, incidence: 0, normal: inlet.normal }];
  for (let turn = 0; turn < 100; turn++) {
    let end = Infinity;
    let hit = 0;
    for (const side of [-1, 1]) {
      const outside = (t: number) => edge(t, side).sub(p).cross(dir) * side >= 0;
      let low = u;
      while (low < Math.min(end, 1)) {
        let high = Math.min(1, low + 1 / 384);
        if (outside(high)) {
          for (let i = 0; i < 32; i++) {
            const mid = (low + high) * 0.5;
            if (outside(mid)) high = mid;
            else low = mid;
          }
          if (high < end) {
            end = high;
            hit = side;
          }
          break;
        }
        low = high;
      }
    }
    if (!hit) {
      const outlet = section(1);
      const length = outlet.center.clone().sub(p).dot(outlet.tangent) / dir.dot(outlet.tangent);
      path.push({ p: p.clone().addScaledVector(dir, length), u: 1, incidence: 0, normal: outlet.tangent });
      break;
    }
    u = end;
    p = edge(u, hit);
    const tangent = edge(u + 0.000001, hit)
      .sub(edge(u - 0.000001, hit))
      .normalize();
    const normal = new Vector2(-tangent.y * hit, tangent.x * hit);
    const incidence = Math.acos(Math.min(1, Math.abs(normal.dot(dir))));
    path.push({ p, u, incidence, normal });
    if (incidence < critical) break;
    dir.addScaledVector(normal, -2 * normal.dot(dir)).normalize();
  }
  return path;
}

// A cutter briefly diverts a segment at the nozzle. Light falls to zero
// BEFORE the segment leaves the lip, and returns after the entire path
// fills. Every visible drop keeps its original ballistic time of flight.
export const cutDuration = 0.315;
const repeat = 52;
export const schedule = arches.map(({ rise }, index) => ({
  delay: 0.86 * index,
  duration: stream(rise).duration,
  cut: 18 + 3.65 * index,
}));
export function sinceCut(time: number, index: number) {
  const dt = time - schedule[index]!.cut;
  return dt - repeat * Math.floor(dt / repeat);
}
export function filled(time: number, index: number, age: number) {
  return time - age >= schedule[index]!.delay && sinceCut(time - age, index) >= cutDuration;
}
export function transmitted(time: number, index: number) {
  const { delay, duration } = schedule[index]!;
  const phase = sinceCut(time, index);
  const x = Math.max(
    0,
    Math.min(
      1,
      (time - delay - duration - 1.6) / 0.95,
      (phase - duration - cutDuration - 0.09) / 0.46,
      (repeat - phase - 0.04) / 0.28,
    ),
  );
  return x * x * (3 - 2 * x);
}

// Finite meridional fan at the injection lens. Independent rays preserve
// the concentration near the lip and gradually separate downstream.
export function guidedFan(rise: number, centre: number) {
  return [1, 12, 66, 220, 495, 792, 924, 792, 495, 220, 66, 12, 1].map((weight, i) => ({
    weight: weight / 4096,
    path: internalPath(rise, centre + 0.004 * (i - 6)),
  }));
}
