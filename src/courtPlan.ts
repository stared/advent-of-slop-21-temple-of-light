// The datum runs unbroken through the return mirror, the hall and the
// detector vault. A flush glass strip protects the source beneath it.
export const court = { x: 32, z: 4, bed: 0, height: 11.48 };
export const tracks = [9.4, 8, 6.6, 5.2, 3.8, 2.4];
export const well = { half: 0.52, length: 1.74, depth: 0.72, axis: -0.43, stop: -0.24, glass: 0.048 };
export function ground(_x: number, _z: number) {
  return court.bed;
}
