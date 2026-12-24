// The datum runs unbroken through the return mirror, the hall and the
// detector vault. A flush glass disc protects the source beneath it.
export const court = { x: 32, z: 4, bed: 0, height: 11.48 };
// Both passage linings butt against the back of the same masonry.
export const courtWall = { face: -8, back: -8.3 };
export const tracks = [8.3, 6.45, 4.6, 2.85];
export const well = {
  radius: 1.98,
  exit: -0.818,
  crystal: 0.054,
  objective: 0.24,
  clear: 0.12,
  branch: 0.665,
  depth: 0.72,
  axis: -0.43,
  stop: -0.24,
  rotor: -0.493,
  dump: 1.04,
  glass: 0.048,
};
export function ground(_x: number, _z: number) {
  return court.bed;
}
