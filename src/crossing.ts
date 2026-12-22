import { MathUtils, Vector3 } from 'three';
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
      lift: 5.16 * MathUtils.smootherstep(travel, 0.78, duration),
      laser: !open && travel > 0 ? 0 : 1 - MathUtils.smootherstep(travel, 0.05, 1.86),
    };
  };
}
