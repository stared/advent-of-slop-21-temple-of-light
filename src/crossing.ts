import { stroke } from './drive.ts';
import { MathUtils, Vector3, type Vector4 } from 'three';
import { tilt } from './sun.ts';
import { roof } from './grating.ts';

// A plane mirror cuts a short interval out of the undiffracted order.
// It is inclined in both axes. The long rectangle arriving at the vault
// is a parallelogram on the vertical sheet, not a second round spotlight.
export const fold = {
  height: 3.55,
  z: -50.05,
  slope: 0.388,
  halfLength: 1.0,
  halfWidth: 0.62,
  aperture: 1.5,
  ceiling: 5.09,
  shutterX: 14.45,
  west: 12.5,
  east: 16,
};
export const fromRoof = new Vector3(-tilt, -1, 0).normalize();
export const toRain = new Vector3(-1, 0, fold.slope).normalize();
export const foldNormal = toRain.clone().sub(fromRoof).normalize();
export const bend = new Vector3(roof.x - tilt * (roof.y - fold.height), fold.height, fold.z);

export function axisZ(x: number) {
  return bend.z + (bend.x - x) * fold.slope;
}
export function facePoint(u: number, v: number) {
  const edge = new Vector3(u, 0, v);
  const delta = -edge.dot(foldNormal) / fromRoof.dot(foldNormal);
  return bend.clone().add(edge).addScaledVector(fromRoof, delta);
}
export function rayAtX(point: Vector3, direction: Vector3, x: number) {
  return point.clone().addScaledVector(direction, (x - point.x) / direction.x);
}

export const stop = [18.91, axisZ(fold.east), 2.52, 1.58] as const;
export const wetStop = [11.43, axisZ(fold.west), 0.86, 1.42] as const;
const inside = (x: number, z: number, [cx, cz, w, d]: typeof stop | typeof wetStop) =>
  Math.abs(x - cx) < w && Math.abs(z - cz) < d;

// The first approach is from the spectrum gallery. Once the linkage is
// released, the plate on the wet side can lift it too. Only the original
// tread under the projector, far from the moving leaf, can close it.
export function reveal() {
  let travel = 0,
    open = false,
    released = false;
  const duration = 5.4;
  return function (dt: number, x: number, z: number, atProjector = false) {
    const wasOpen = open;
    const before = travel;
    if (inside(x, z, stop) || (released && inside(x, z, wetStop))) open = true;
    if (atProjector && Math.hypot(x - fold.shutterX, z - axisZ(fold.shutterX)) > 18) open = false;
    released ||= open;
    travel = MathUtils.clamp(travel + (open ? dt : -dt), 0, duration);
    const settle = open ? before < duration && travel === duration : before > 0 && travel === 0;
    return {
      start: open !== wasOpen,
      open,
      settle,
      lift: stroke(travel - 0.78, 5.16, duration - 0.78, 0.58),
      laser: !open && travel > 0 ? 0 : 1 - MathUtils.smootherstep(travel, 0.05, 1.86),
    };
  };
}

// Sort equal-power bundles by the height needed to clear both faces of
// the shutter. A prefix sum gives the energy and centroid of the exposed
// part of the footprint without repeating the quadrature every frame.
export function foldedFootprint(slopes: readonly { x: number; y: number }[], screenZ: number) {
  const samples: { height: number; at: Vector3 }[] = [];
  for (const s of slopes) {
    const incoming = new Vector3(-s.x, -1, -s.y);
    const outgoing = incoming.clone().reflect(foldNormal);
    for (let i = 0; i < 16; i++) {
      const origin = new Vector3(roof.x + roof.width * ((i + 0.5) / 16 - 0.5), roof.y, bend.z);
      for (let j = 0; j < 20; j++) {
        origin.z = bend.z + 2 * fold.halfLength * ((j + 0.5) / 20 - 0.5);
        // Parametrize by z at the mirror. Correct the incident z at
        // the roof so each sample falls on the active silver rectangle.
        const t = bend.clone().sub(origin).dot(foldNormal) / (incoming.x * foldNormal.x - foldNormal.y);
        const hit = new Vector3(origin.x - s.x * t, origin.y - t, origin.z);
        const u = hit.x - bend.x - tilt * (hit.y - bend.y);
        if (Math.abs(u) > fold.halfWidth || Math.abs(origin.z + s.y * t - roof.z) > roof.length / 2) continue;
        const height = rayAtX(hit, outgoing, fold.shutterX).y + 0.12 * Math.abs(outgoing.y / outgoing.x);
        samples.push({ height, at: hit.clone().addScaledVector(outgoing, (screenZ - hit.z) / outgoing.z) });
      }
    }
  }
  samples.sort((a, b) => a.height - b.height);
  const sum = [new Vector3()];
  for (const { at } of samples) sum.push(sum.at(-1)!.clone().add(at));
  return (lift: number, out: Vector4) => {
    let lo = 0,
      hi = samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid]!.height < lift) lo = mid + 1;
      else hi = mid;
    }
    const p = sum[lo]!;
    return lo ? out.set(p.x / lo, p.y / lo, p.z / lo, lo / samples.length) : out.set(0, 0, screenZ, 0);
  };
}
