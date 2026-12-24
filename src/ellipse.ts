import { Vector3, MathUtils } from 'three';

export const centre = new Vector3(-28, 0.74, -57);
export const major = 12.5;
export const focus = 7.8;
export const minor = Math.sqrt(major * major - focus * focus);
export const emitter = centre.clone().add(new Vector3(0, 0, -focus));
export const receiver = centre.clone().add(new Vector3(0, 0, focus));
export const lampRadius = 0.4;
export const globeRadius = 0.52;
export const apertureCount = 9;
export const divergence = 0.009;
export const range = 1.414;
export const spread = 0.194;
export const mirrorPoint = (u: number, v: number) =>
  new Vector3(minor * Math.cos(u) * Math.sin(v), minor * Math.cos(u) * Math.cos(v), major * Math.sin(u)).add(
    centre,
  );

export function normal(p: Vector3) {
  return p
    .clone()
    .sub(centre)
    .divide(new Vector3(minor * minor, minor * minor, major * major))
    .normalize();
}

// A ray leaves the northern focus at elevation alpha, with azimuth phi
// around the major axis. The polar equation gives the first intersection.
// Compute the outgoing direction by specular reflection, independent of F2.
export function reflectAt(alpha: number, phi = 0, da = 0, db = 0) {
  const incoming = new Vector3(
    Math.sin(alpha) * Math.sin(phi),
    Math.sin(alpha) * Math.cos(phi),
    Math.cos(alpha),
  );
  if (da || db) {
    // Offset in the tangent plane of the actual port. Perturbing
    // longitude by 1/sin(alpha) distorts the beam near the end stops.
    const side = Math.cos(alpha) * da;
    incoming.x += side * Math.sin(phi) + db * Math.cos(phi);
    incoming.y += side * Math.cos(phi) - db * Math.sin(phi);
    incoming.z -= Math.sin(alpha) * da;
    incoming.normalize();
  }
  const distance = (minor * minor) / (major - focus * incoming.z);
  const at = emitter.clone().addScaledVector(incoming, distance);
  const outgoing = incoming.clone().reflect(normal(at));
  return { at, distance, incoming, outgoing };
}

// Nine apertures in a common rocking drum. A second sleeve opens from
// the first port outward, exposing the individual fibre outputs in sequence.
export function drumDirection(i: number, pitch: number) {
  // Separate rows on the shell. Its axle runs along x, keeping the
  // lateral component of each exit direction constant during the sweep.
  const skew = [0.002, 0.031, -0.052, 0.083, -0.101, 0.098, -0.084, 0.063, -0.043][i]!;
  const angle = Math.acos(Math.cos(pitch) * Math.cos(skew));
  const phi = Math.atan2(Math.sin(skew), Math.sin(pitch) * Math.cos(skew));
  return { angle, phi };
}
export function drum(t: number, i: number) {
  const pitch = ((13 + 15 * i + 4.7 * Math.sin(Math.max(0, t) * 0.36)) * Math.PI) / 180;
  const start = [5.7, 3.8, 2.1, 0, 8.1, 10.2, 12.3, 14.4, 16.5][i]!;
  const power = MathUtils.smoothstep(t, start, start + 1.4);
  return { ...drumDirection(i, pitch), power };
}
