import { stroke } from './drive.ts';
import { depth, poolWidth, frontWidth, poolLength } from './wake.ts';

// A common pressurised plenum under perforated stone. Equal inlet
// area per square metre gives all four beds the same vertical speed.
export const area = 2 * poolLength * (poolWidth + frontWidth);
export const valve = { x: 0, z: -11, width: 3.42, length: 1.16 };
export const fillTime = 31;
export function fillAt(t: number) {
  const height = stroke(t - 0.55, depth, fillTime, 3.6);
  // A float withdraws the cover of the submerged reflector along z.
  // Keep the dry bed diffuse. The lifted stop also frees the side door.
  const exposed = stroke(t - 0.55 - fillTime, 1, 4.8, 0.65);
  return { height, volume: area * height, exposed };
}
export function supply() {
  let requested = false,
    elapsed = 0;
  return (dt: number, x: number, z: number, parked: boolean, auxiliary: boolean) => {
    const on = Math.abs(x - valve.x) < valve.width / 2 && Math.abs(z - valve.z) < valve.length / 2;
    const click = !requested && (on || auxiliary);
    requested ||= click;
    if (requested && parked) elapsed += dt;
    return { ...fillAt(elapsed), click, latched: requested };
  };
}

// A flush insert of fine silver sawteeth in the west bed. Angles are
// measured from vertical in the plane of the central solar ray.
export const silver = {
  x: -2.355,
  half: 0.078,
  z: -7.5,
  length: 2.64,
  tilt: (13.42 * Math.PI) / 180,
  reflectance: 0.89,
};
export function internalReturn(incidence: number, index: number, incline: number) {
  const angle = Math.asin(Math.sin(incidence) / index) + 2 * incline;
  const sine = index * Math.sin(angle);
  const c = Math.cos(angle),
    t = Math.sqrt(Math.max(0, 1 - sine * sine));
  const rs = (index * c - t) / (index * c + t);
  const rp = (c - index * t) / (c + index * t);
  return { angle, offset: 2 * depth * Math.tan(angle), fraction: (rs * rs + rp * rp) / 2 };
}
