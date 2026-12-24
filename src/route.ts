import { fitsWest, hallMouth, domeMouth, inWestPassage } from './westPlan.ts';
import { screen, housings } from './colourPlan.ts';
import { eastWall } from './grating.ts';
import { court } from './courtPlan.ts';
import { stroke } from './drive.ts';
import { centreZ } from './wake.ts';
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
// For a sloped or round wall, the same inequality supplies the
// displacement back to the walkable side. Axis-aligned faces need no hint.
export type Contact = { x: number; z: number };
function outside(excess: number, nx: number, nz: number, contact?: Contact) {
  if (excess <= 0) return false;
  if (contact) {
    const scale = -(excess + 1e-8) / (nx * nx + nz * nz);
    contact.x = nx * scale;
    contact.z = nz * scale;
  }
  return true;
}
export function blockedNorth(x: number, z: number, gap: number, returnGap = 0, lift = 0, contact?: Contact) {
  if (x > 12.02 && x < 16.82 && Math.abs(z + 47.6) < 3.1) {
    const along = Math.min(fold.east, Math.max(fold.west, x));
    const offset = z - axisZ(along),
      side = Math.sign(offset);
    if (
      outside(Math.abs(offset) - (fold.aperture - 0.39), side * (along === x ? fold.slope : 0), side, contact)
    )
      return true;
    return lift < 1.98 && Math.abs(x - fold.shutterX) < 0.53;
  }
  // Test the staggered western route before the neighbouring vaults.
  if (z > domeMouth.z - 0.38 && (x < hallMouth.x + 0.47 || (x < -2.5 && z < -18.5 && z > -26.32))) {
    return !fitsWest(x, z, clearance);
  }
  if (inMirrorRoom(x, z)) {
    if (x > -17.32) return Math.abs(z + 57) > 1.88;
    if (x < -38.64 || Math.abs(z + 57) > 14.62) return true;
    const dx = x + 28,
      dz = z + 57 - (z < -57 ? -7.8 : 7.8);
    const r = Math.hypot(dx, dz);
    return r === 0 || outside(0.94 - r, -dx / r, -dz / r, contact);
  }
  if (inReturn(x, z)) return blockedReturn(x, z, returnGap, contact);
  const a = Math.abs(x);
  if (z > -17.87) return x < -14.53;
  if (z > -26.32 && a > 1.82) return true;
  if (Math.abs(z + 19.33) < 0.51 && a + 0.32 > gap) return true;
  if (z >= -48.68) return a > 12.02 || inPool(x, z, pool);
  if (z > -50.32) return Math.abs(a - 8.8) > 1.72;
  if (z >= -63.68) return a > 11.62 || inPool(a, z, channel);
  if (z > -76.12) return a > 1.87;
  if (z < -79.88 || x < -1.88) return true;
  return outside(-1.1 - (x + z - entryZ), -1, -1, contact);
}

// Retract once on crossing the brass tread or approaching its inner edge.
export const gateTravel = 3.36;
function gate(onTread: (x: number, z: number) => boolean) {
  let time = 0;
  return (dt: number, x: number, z: number, remote = false) => {
    const release = time === 0 && (remote || onTread(x, z));
    const before = time;
    if (release || time > 0) time += dt;
    return {
      release,
      settle: before < gateTravel && time >= gateTravel,
      gap: stroke(time - 0.16, 2.24, gateTravel - 0.16, 0.48),
    };
  };
}

// A pair of dog-legs keeps the light of the great roof out of the other
// rooms. Their inside corners still have the same shoulder clearance.
export const entryZ = -78,
  exitZ = -11;
export const bridgeX = 32;
export const doorWidth = 2.2;
export const stairX = 24;
// Set the return mirror to bisect the actual two sightlines. At eye
// height the axis through the first sunbeam and that of the source under glass
// see each other. The player slides along this same silvered face.
export const homePlate = (() => {
  const x = 23.5,
    z = -11.86;
  const first = Math.hypot(x, centreZ - z),
    last = Math.hypot(court.x - x, court.z - z);
  const a = -x / first + (court.x - x) / last,
    b = (centreZ - z) / first + (court.z - z) / last;
  const norm = Math.hypot(a, b);
  // Run the frame from wall to wall. The optical axis need not
  // strike the geometrical middle of the plate.
  const nx = a / norm,
    nz = b / norm;
  const left = (z - exitZ + doorWidth) / -nx,
    right = (stairX + doorWidth - x) / nz;
  const shift = (right - left) * 0.5;
  return { x: x + nz * shift, z: z - nx * shift, nx, nz, width: left + right - 0.22, axisX: x, axisZ: z };
})();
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
export function blockedReturn(x: number, z: number, opening: number, contact?: Contact) {
  if (z < -72.68) {
    const offset = entryZ - z;
    if (
      offset >= -doorWidth &&
      outside(
        (x - chamfer.x) * chamfer.dx + (offset - chamfer.z) * chamfer.dz + 0.38,
        chamfer.dx,
        -chamfer.dz,
        contact,
      )
    )
      return true;
    if (x > 34.2 - clearance) return true;
    if (Math.abs(x - bridgeX) < 1.88 && z > entryZ) return false;
    return Math.abs(z - entryZ) > doorWidth - clearance;
  }
  if (z > -16.32) {
    const inlet = Math.abs(x - bridgeX) < 1.86;
    const outlet = Math.abs(x - stairX) < 1.86;
    if (z > -7.68) {
      if (z > court.z) {
        const dx = x - court.x,
          dz = z - court.z,
          r = Math.hypot(dx, dz);
        return outside(r - 11.4, dx / r, dz / r, contact);
      }
      if (x < 20.36 || x > 43.64) return true;
      return false;
    }
    if (inlet) return false;
    if (z < exitZ - 1.86) return true;
    const { x: mx, z: mz, nx, nz } = homePlate;
    if (outside(0.38 - (x - mx) * nx - (z - mz) * nz, -nx, -nz, contact)) return true;
    if (outlet && z > exitZ) return false;
    if (x > stairX + 1.86) return true;
    if (Math.abs(x - 15.29) < 0.52 && Math.abs(z - exitZ) + clearance > opening) return true;
    return Math.abs(z - exitZ) > 1.86;
  }
  if (x < 16.82 || x > eastWall - 0.82) return true;
  if (z > screen.z - clearance && Math.abs(x - screen.x) < 1.82) return true;
  // At a corner the contact normal is radial. Use the same sliding
  // response as at the two foci so a shoulder can brush past the rim.
  for (const { low, high } of housings) {
    const dx = x - Math.max(low.x, Math.min(x, high.x));
    const dz = z - Math.max(low.z, Math.min(z, high.z));
    if (Math.abs(dx) >= clearance || Math.abs(dz) >= clearance) continue;
    const r = Math.hypot(dx, dz);
    if (r === 0 || outside(clearance - r, -dx / r, -dz / r, contact)) return true;
  }
  return returnPools.some((pool) => inPool(x, z, pool));
}

// The projector tread doubles as the inside release. Anyone coming
// via the roof gallery must be able to leave by the original gate.
export const northGate = () =>
  gate((x, z) => (z <= -15.1 && z >= -18.98 && Math.abs(x) < 2.1) || crosses(x, z, thresholds.projector));

// The north door occludes one sight line only. It says nothing about
// the two other entrances, or the view from within the water vaults.
export function seesVaults(
  z: number,
  inGallery: boolean,
  throughSide: boolean,
  gap: number,
  facesDoor: boolean,
) {
  if (inGallery) return z < -72 || throughSide;
  return z < -18.5 || (gap > 0 && facesDoor);
}
// The reverse feed also needs a request for light. When the side
// shutter is open, daylight already illuminates the sheet.
export function callProjector(x: number, z: number, sideRequested: boolean) {
  return crosses(x, z, thresholds.projector) || (!sideRequested && crosses(Math.abs(x), z, thresholds.jets));
}
export function supplyRain(x: number, z: number, gap: number, sideRequested: boolean) {
  return (
    sideRequested ||
    (gap > 0.32 && z <= -19 && z >= -26 && Math.abs(x) < 2.1) ||
    callProjector(x, z, sideRequested)
  );
}
export const eastGate = () => gate((x, z) => crosses(x, z, thresholds.return));
export function inMirrorRoom(x: number, z: number) {
  if (inWestPassage(x, z)) return false;
  return z <= -50.32 && z >= -63.68 ? x < -11.62 : x < -12.02 && z < -40;
}

// A panel can only trip from within its own passage. A visitor following
// the far wall of a gallery should never start the next room by accident.
export const thresholds = {
  projector: [0, -24.9, 2.1, 1.1],
  jets: [8.8, -48.35, 1.94, 1.1],
  jetReturn: [0, -65.7, 2.1, 1.1],
  mirror: [-15.2, -57, 1.1, 2.1],
  viewing: [-10.36, -20.32, 1.11, 0.94],
  supply: [-17, -27, 1.58, 1.05],
  southMirror: [-28, -40, 1.58, 1.05],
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
    visited ||= x >= 16.82 && x <= eastWall - 0.82 && z >= -72.68 && z < -16.32;
    return visited && x < 14.4 && x > -14.4 && z > -17.73;
  };
}

// Any of the three approaches can be the first. The hydraulic sequence
// itself runs just once and is independent of which tread released it.
export function atJetTread(x: number, z: number) {
  return (
    crosses(Math.abs(x), z, thresholds.jets) ||
    crosses(x, z, thresholds.jetReturn) ||
    crosses(x, z, thresholds.supply) ||
    crosses(x, z, thresholds.southMirror)
  );
}
