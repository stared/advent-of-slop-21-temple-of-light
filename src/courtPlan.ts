// Plan of the circular, shallowly dished projection floor. All the
// entrance thresholds meet level ground. The central screen is flat.
export const court = { x: 32, z: 4, bed: -1.35, height: 14.5, inner: 5.72, outer: 11.86 };
export function ground(x: number, z: number) {
  const r = Math.hypot(x - court.x, z - court.z);
  const t = Math.max(0, Math.min(1, (r - court.inner) / (court.outer - court.inner)));
  const end = Math.min(t, 1 - t);
  const a = 0.12;
  const slope = end < a ? (end * end) / (2 * a * (1 - a)) : (end - 0.5 * a) / (1 - a);
  return court.bed * (t < 0.5 ? 1 - slope : slope);
}
