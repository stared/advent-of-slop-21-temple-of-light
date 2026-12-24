import { MathUtils, Vector3 } from 'three';
import { axisZ, fold } from './crossing.ts';
import { inWestPassage, darkMouth, domeMouth, amberMouth } from './westPlan.ts';
import { inMirrorRoom, inReturn } from './route.ts';

type Mouth = { axis: 'x' | 'z'; plane: number; mid: number; width: number };
const across = (plane: number, mid: number, width: number): Mouth => ({ axis: 'z', plane, mid, width });
const side = (plane: number, mid: number, width: number): Mouth => ({ axis: 'x', plane, mid, width });
const rainDoor = across(-26, 0, 2.2);
const domeDoor = side(-12, -57, 2.2);
const domeExit = side(-17, -57, 2.2);
const throat = across(-64, 0, 2.2);
const corner = across(-75.8, 0, 2.2);
const gallery = [fold.west, fold.shutterX, fold.east].map((x) => side(x, axisZ(x), fold.aperture));
const aisles = [-1, 1].map((s) => [-49, -50].map((z) => across(z, s * 8.8, 2.05)));

// In plan, the path through a sequence of doorways is a taut string.
// For each opening, intersect the line between its neighbours with
// the clear interval, or bend around the nearer jamb. If both ends
// lie on one side, reflect one endpoint for the minimum-length path.
function through(a: Vector3, b: Vector3, gate: Mouth, p: Vector3) {
  const k = gate.axis,
    l = k === 'x' ? 'z' : 'x';
  const left = Math.abs(a[k] - gate.plane),
    right = Math.abs(b[k] - gate.plane);
  const t = left / Math.max(0.000001, left + right);
  p[k] = gate.plane;
  p[l] = MathUtils.clamp(a[l] + (b[l] - a[l]) * t, gate.mid - gate.width, gate.mid + gate.width);
}

const knots = Array.from({ length: 18 }, () => new Vector3());
const horizontal = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
export function stringPath(from: Vector3, to: Vector3, gates: readonly Mouth[], apparent: Vector3) {
  if (gates.length === 0) {
    apparent.copy(from);
    return from.distanceTo(to);
  }
  const n = gates.length;
  knots[0]!.copy(from);
  knots[n + 1]!.copy(to);
  for (let i = 1; i <= n; i++) through(from, to, gates[i - 1]!, knots[i]!);
  for (let j = 0; j < 6 && n > 1; j++)
    for (let k = 1; k <= n; k++) {
      const i = j % 2 === 0 ? k : n + 1 - k;
      through(knots[i - 1]!, knots[i + 1]!, gates[i - 1]!, knots[i]!);
    }
  let length = 0;
  let last = from;
  for (let i = 1; i <= n + 1; i++) {
    const p = knots[i]!;
    length += horizontal(knots[i - 1]!, p);
    if (i <= n && horizontal(p, to) > 0.001) last = p;
  }
  // With the vertical line of sight below the lintels, distribute
  // height along the unfolded path. The virtual source has the real
  // path length so the panner's distance law remains continuous.
  const scale = length / Math.max(0.001, horizontal(to, last));
  apparent.set(to.x + (last.x - to.x) * scale, from.y, to.z + (last.z - to.z) * scale);
  return Math.hypot(length, from.y - to.y);
}

export function soundRoutes(ear: Vector3, lift: number, northGap: number) {
  const { x, z } = ear;
  const west = inWestPassage(x, z);
  const dome = inMirrorRoom(x, z) || west;
  const gallerySide = !dome && x > fold.west && z < -16 && z > -73;
  const north = z < -64 && !dome && !gallerySide;
  const jets = dome || north || (!gallerySide && z < -49.5);
  const common: Mouth[] = [];
  let gain = 1;
  if (dome) {
    common.push(domeDoor);
    if (west || x < -17) common.push(domeExit);
    if (west) {
      // The shortest open route to the water crosses the two elbows
      // between the receiving globe and the darkroom. Lose the last
      // trace of it around the far return to the entrance hall.
      common.push(across(domeMouth.z, domeMouth.x, domeMouth.half));
      if (z > -34.8) common.push(across(-34.8, -28, 1.6));
      if (x > -26.4) common.push(side(-26.4, -33.2, 1.6));
      if (x > -18.6 || z > -31.6) common.push(side(-18.6, -33.2, 1.6));
      if (z > -31.6) common.push(across(-31.6, -17, 1.6));
      if (z > amberMouth.z) {
        common.push(across(amberMouth.z, amberMouth.x, amberMouth.half));
        if (x < darkMouth.x || z > -19.24) {
          common.push(side(darkMouth.x, darkMouth.z, darkMouth.half));
          gain = 1 - MathUtils.smoothstep(z, -20.1, -16.5);
        }
      }
    }
  } else if (north) {
    common.push(throat);
    if (z < -75.8) common.push(corner);
    gain = 1 - MathUtils.smoothstep(x, 0, 10);
  } else if (gallerySide) {
    for (const gate of gallery) if (x > gate.plane) common.push(gate);
    if (x > fold.shutterX) gain = MathUtils.smoothstep(lift, 0, 1.9);
    gain *= (1 - MathUtils.smoothstep(z, -26, -16)) * MathUtils.smoothstep(z, -73, -69);
  } else if (inReturn(x, z)) {
    gain = 0;
  } else if (z > -26) {
    common.push(rainDoor);
    if (z > -19.33) {
      common.push(across(-19.33, 0, northGap));
      gain = MathUtils.smoothstep(northGap, 0, 1.1) * (1 - MathUtils.smoothstep(z, -19.33, -7.5));
    }
  }
  // Inside an aisle the listener has already passed one edge. Both
  // sources still bend around their respective far jambs. Include only
  // this aisle so the apparent direction cannot jump to the other one.
  if (!dome && !gallerySide && z <= -49 && z >= -50) {
    const [south, north] = aisles[x > 0 ? 1 : 0]!;
    return { gain, rain: [[south!]], jet: [[north!]] };
  }
  const crossings = aisles.map(([south, north]) =>
    jets ? [south!, north!, ...common] : [north!, south!, ...common],
  );
  return { gain, rain: jets ? crossings : [common], jet: jets ? [common] : crossings };
}

const other = new Vector3();
export function propagation(from: Vector3, ear: Vector3, routes: Mouth[][], apparent: Vector3) {
  const direct = from.distanceTo(ear);
  const a = stringPath(from, ear, routes[0]!, apparent);
  let length = a;
  if (routes.length === 2) {
    const b = stringPath(from, ear, routes[1]!, other);
    // Keep the apparent direction continuous where the two aisles
    // are equally near, while retaining the first arrival time.
    length = Math.min(a, b);
    apparent.lerp(other, MathUtils.smoothstep(a - b, -1.4, 1.4));
    apparent.sub(ear).setLength(length).add(ear);
  }
  const extra = Math.max(0, length - direct);
  // A broadband approximation to diffraction loss. Greater detours
  // remove high frequencies first. No additional bed of sound.
  return { length, transmission: 1 / Math.sqrt(1 + extra * 18), cutoff: 18000 / Math.sqrt(1 + extra * 160) };
}
