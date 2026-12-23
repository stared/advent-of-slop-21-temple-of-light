import { court } from './courtPlan.ts';
import { stroke } from './drive.ts';
import { axisZ, fold } from './crossing.ts';
// Plan of the water vaults, in metres. Rectangles are centre and half extents.
// Keep a small clearance around wet coping, wall faces and the moving gate.
export type Footprint = [number, number, number, number];
// The rear coping stops just beyond the splash zone. Walk along it to
// see the angular colours on the source side of the droplet curtain.
export const pool: Footprint = [0, -36.5, 6.6, 5.8];
const clearance = 0.32;
export const channel: Footprint = [4.1, -57, 1.65, 3.8];

export function inPool(x: number, z: number, [cx, cz, w, d]: Footprint) {
  return Math.abs(x - cx) < w + clearance && Math.abs(z - cz) < d + clearance;
}
export function blockedNorth(x: number, z: number, gap: number, returnGap = 0, lift = 0) {
  if (x > 12.02 && x < 16.82 && Math.abs(z + 47.6) < 3.1) {
    const along = Math.min(fold.east, Math.max(fold.west, x));
    if (Math.abs(z - axisZ(along)) > fold.aperture - 0.39) return true;
    return lift < 1.98 && Math.abs(x - fold.shutterX) < 0.53;
  }
  if (inMirrorRoom(x, z)) {
    if (x > -17.32) return Math.abs(z + 57) > 1.88;
    if (x < -38.64 || Math.abs(z + 57) > 14.62) return true;
    return Math.hypot(x + 28, Math.abs(z + 57) - 7.8) < 0.94;
  }
  if (inReturn(x, z)) return blockedReturn(x, z, returnGap);
  const a = Math.abs(x);
  if (z > -17.87) return x < -14.53;
  if (z > -26.32 && a > 1.82) return true;
  if (Math.abs(z + 19.33) < 0.51 && a + 0.32 > gap) return true;
  if (z >= -48.68) return a > 12.02 || inPool(x, z, pool);
  if (z > -50.32) return Math.abs(a - 8.8) > 1.72;
  if (z >= -63.68) return a > 11.62 || inPool(a, z, channel);
  if (z > -76.12) return a > 1.87;
  if (z < -79.88 || x < -1.88) return true;
  return x + (z - entryZ) < -1.1;
}

// Retract once on crossing the brass tread or approaching its inner edge.
function gate(onTread: (x: number, z: number) => boolean) {
  let time = 0;
  return (dt: number, x: number, z: number) => {
    const release = time === 0 && onTread(x, z);
    const before = time;
    if (release || time > 0) time += dt;
    return { release, settle: before < 3.36 && time >= 3.36, gap: stroke(time - 0.16, 2.24, 3.2, 0.48) };
  };
}

// A pair of dog-legs keeps the light of the great roof out of the other
// rooms. Their inside corners still have the same shoulder clearance.
export const entryZ = -78,
  exitZ = -11;
export const bridgeX = 32;
export const doorWidth = 2.2;
export const stairX = 24;
export const returnPools: Footprint[] = [];
for (const z of [-62.5, -26.5])
  for (const side of [-1, 1]) {
    returnPools.push([bridgeX + 6.6 * side, z, 4.35, 7.56]);
  }
export function inReturn(x: number, z: number) {
  return x > (z < -74 ? 10.12 : 14.53);
}
// The outside corners are cut back at a shallow angle so the sightline
// along the passage meets the blue end of the grating's first order.
const angle = (35.5 * Math.PI) / 180;
export const chamfer = {
  dx: Math.sin(angle),
  dz: Math.cos(angle),
  length: 4.62,
  x: bridgeX + doorWidth - 2.31 * Math.cos(angle),
  z: doorWidth - 2.31 * Math.sin(angle),
};
export function blockedReturn(x: number, z: number, opening: number) {
  if (z < -72.68) {
    const offset = entryZ - z;
    if (offset >= -doorWidth && (x - chamfer.x) * chamfer.dx + (offset - chamfer.z) * chamfer.dz > -0.38)
      return true;
    if (x > 34.2 - clearance) return true;
    if (Math.abs(x - bridgeX) < 1.88 && z > entryZ) return false;
    return Math.abs(z - entryZ) > doorWidth - clearance;
  }
  if (z > -16.32) {
    const inlet = Math.abs(x - bridgeX) < 1.86;
    const outlet = Math.abs(x - stairX) < 1.86;
    if (z > -7.68) {
      if (z > court.z) return Math.hypot(x - court.x, z - court.z) > 11.4;
      if (x < 20.36 || x > 43.64) return true;
      return false;
    }
    if (inlet) return false;
    if (z < exitZ - 1.86) return true;
    if (x - stairX - (z - exitZ) > 1.1) return true;
    if (outlet && z > exitZ) return false;
    if (x > stairX + 1.86) return true;
    if (Math.abs(x - 15.29) < 0.52 && Math.abs(z - exitZ) + clearance > opening) return true;
    return Math.abs(z - exitZ) > 1.86;
  }
  if (x < 16.82 || x > 51.18) return true;
  return returnPools.some((pool) => inPool(x, z, pool));
}

export const northGate = () => gate((x, z) => z <= -15.1 && z >= -18.98 && Math.abs(x) < 2.1);
export const eastGate = () => gate((x, z) => crosses(x, z, thresholds.return));
export function inMirrorRoom(x: number, z: number) {
  return z <= -50.32 && z >= -63.68 ? x < -11.62 : x < -12.02 && z < -40;
}

// A panel can only trip from within its own passage. A visitor following
// the far wall of a gallery should never start the next room by accident.
export const thresholds = {
  projector: [0, -24.9, 2.1, 1.1],
  jets: [8.8, -48.35, 1.94, 1.1],
  mirror: [-15.2, -57, 1.1, 2.1],
  counter: [32, -9.1, 2.1, 1.1],
  return: [24, -9.1, 2.1, 1.1],
} as const;
export function crosses(x: number, z: number, [cx, cz, w, d]: Readonly<Footprint>) {
  return Math.abs(x - cx) <= w && Math.abs(z - cz) <= d;
}

// Both the end passage and the wet shortcut lead to the same instrument.
// Remember a visit to the grating even if the visitor doubles back.
export function returnJourney() {
  let visited = false;
  return (x: number, z: number) => {
    visited ||= x >= 16.82 && x <= 51.18 && z >= -72.68 && z < -16.32;
    return visited && x < 14.4 && z > -17.73;
  };
}
