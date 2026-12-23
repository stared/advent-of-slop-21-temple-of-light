import { stroke } from './drive.ts';
import { MathUtils } from 'three';
import { tilt } from './sun.ts';
import { optics } from './eclipse.ts';

// A single horizontal slide. The leading edge runs along +z. Both ramps
// are outside the clear bore, so the aperture never stops mid-stroke.
export const well = {
  x: tilt * optics.height,
  y: optics.height,
  z: optics.z,
  radius: optics.radius,
  rise: 0.84,
  flare: 0.055,
  lip: 0.028,
  thickness: 0.126,
  runout: 0.18,
  speed: 0.46,
  lead: 0.1,
  mirror: 1.2,
};
export const closedEdge = -well.radius - well.runout;
export const travelTime = (2 * well.radius + 4 * well.runout) / well.speed;
const ramp = (2 * well.runout) / well.speed;

export function edgeAt(t: number) {
  return closedEdge + stroke(t, -2 * closedEdge, travelTime, ramp);
}

// Area fraction and first moment of the circular segment below the edge.
// Radiance per unit area stays constant as the illuminated area grows.
export function segment(radius: number, edge: number) {
  if (radius <= 0 || edge <= -radius) return { fraction: 0, centre: -radius };
  if (edge >= radius) return { fraction: 1, centre: 0 };
  const q = MathUtils.clamp(edge / radius, -1, 1);
  const a = Math.sqrt(1 - q * q);
  const area = Math.acos(-q) + q * a;
  return { fraction: area / Math.PI, centre: Math.max(-radius, (-2 * radius * a ** 3) / (3 * area)) };
}
