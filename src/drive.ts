// Integral of a half-cosine velocity ramp. Acceleration is zero at both
// stops and where the drive reaches its constant feed rate.
export function stroke(t: number, distance: number, duration: number, ramp: number) {
  if (t <= 0) return 0;
  if (t >= duration) return distance;
  const speed = distance / (duration - ramp);
  const end = Math.min(t, duration - t);
  if (end >= ramp) return speed * (t - ramp / 2);
  const run = speed * 0.5 * (end - (ramp / Math.PI) * Math.sin((Math.PI * end) / ramp));
  return t < ramp ? run : distance - run;
}
