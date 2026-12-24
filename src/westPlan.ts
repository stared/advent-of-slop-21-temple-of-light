import { Vector3, MathUtils, Path } from 'three';

// South to north. Two staggered throats absorb the stray light from
// the hall and the ellipsoid. Dimensions are the clear faces in metres.
export const obscura = {
  west: -18.8,
  east: -2.62,
  south: -19.24,
  north: -25.25,
  height: 12.4,
  aperture: new Vector3(-4.95, 6.32, -19.12),
  radius: 0.017,
  clearance: 0.34,
  stop: { distance: 0.121, left: -0.084, right: 0.234, bottom: -0.122, top: 0.13 },
  // Pinhole field measured in transverse metres per axial metre.
  tanX: 2.16,
  tanY: 1.26,
};
export const hallMouth = { x: -15, z: -13, half: 1.6, height: 3.26 };
export const domeMouth = { x: -28, z: -42, half: 1.6, height: 3.26 };
export const darkMouth = { x: -18.8, z: -21.7, half: 1.6, height: 3.26 };
export const amberMouth = { x: -17, z: -25.25, half: 1.6, height: 3.26 };
// Equal splays on opposite sides let the oblique sky and floor
// rays through while excluding direct views into adjacent corridors.
export function fieldStop(side: number) {
  const { left, right, top, bottom } = obscura.stop;
  const path = new Path();
  path.moveTo(left * side, bottom * side);
  path.lineTo(left * side, top * side);
  path.lineTo(right * side, top * side);
  path.lineTo(right * side, bottom * side);
  path.closePath();
  return path;
}
type Rectangle = readonly [west: number, east: number, north: number, south: number];
// Positive overlaps at the elbows give the same clearance around each
// inside corner. Extend the two outer ends into the adjoining paving.
const aisles: Rectangle[] = [
  [-23.2, -14, -14.6, -11.4],
  [-23.2, -20, -23.3, -11.4],
  [-23.2, -16, -23.3, -20.1],
  [obscura.west, obscura.east, obscura.north, obscura.south],
  [-18.6, -15.4, -34.8, -24],
  [-29.6, -15.4, -34.8, -31.6],
  [-29.6, -26.4, -43, -31.6],
];
export function inWestPassage(x: number, z: number) {
  return z > domeMouth.z && (x < hallMouth.x || (z < obscura.south && z > -26 && x < obscura.east));
}
export function fitsWest(x: number, z: number, clearance: number) {
  return aisles.some(
    ([l, r, t, b]) => x >= l + clearance && x <= r - clearance && z >= t + clearance && z <= b - clearance,
  );
}
// Map a point in the entrance to a point on the receiver via the hole.
// The very same ray is used for wall layout and the visibility tests.
export function castAt(point: Vector3, z = obscura.north, pupil = obscura.aperture) {
  return point
    .clone()
    .sub(pupil)
    .multiplyScalar((z - pupil.z) / (point.z - pupil.z))
    .add(pupil);
}

// Keep the dark end within the precision of the half-float frame.
// The spatial scale cancels exactly in the display pass. It must be
// unity anywhere the eye can see out of either light trap.
export function adaptationAt(x: number, z: number) {
  const south = MathUtils.smoothstep(-x, 15, 18.3);
  const north = MathUtils.smoothstep(z, -42, -38.5);
  const range = inWestPassage(x, z) ? Math.min(north, z > -19.24 ? south : 1) : 0;
  const scale = range * 14 * MathUtils.smoothstep(-z, 16.75, 20.1) * MathUtils.smoothstep(x, -24.8, -19);
  return { range, scale };
}
