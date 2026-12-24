import type { Contact } from './route.ts';
import { stroke } from './drive.ts';
import { MathUtils, Vector3 } from 'three';
import { edgeAt, travelTime, well } from './oculus.ts';

export const walkSpeed = 1.55;
export const runSpeed = 3.95;

// Integrate the exponential approach to the requested velocity over the
// whole frame. Sampling only the final velocity oversteps on longer frames.
export function stride(velocity: Vector3, target: Vector3, dt: number, displacement: Vector3) {
  const rate = 11;
  const change = -Math.expm1(-rate * dt);
  displacement
    .copy(velocity)
    .sub(target)
    .multiplyScalar(change / rate)
    .addScaledVector(target, dt);
  velocity.lerp(target, change);
}

// Project a blocked step onto the actual wall rather than discarding
// both coordinates against diagonal glass. Preserve tangential momentum.
// Movement is already subdivided to at most 33 mm per step.
export function walker(blocked: (x: number, z: number, contact?: Contact) => boolean) {
  const correction = { x: 0, z: 0 };
  return (pos: Vector3, velocity: Vector3, step: Vector3) => {
    const x = pos.x + step.x,
      z = pos.z + step.z;
    correction.x = correction.z = 0;
    if (!blocked(x, z, correction)) {
      pos.x = x;
      pos.z = z;
      return;
    }
    const { x: dx, z: dz } = correction;
    const size = dx * dx + dz * dz;
    if (size > 0 && !blocked(x + dx, z + dz)) {
      pos.x = x + dx;
      pos.z = z + dz;
      const inward = Math.min(0, (velocity.x * dx + velocity.z * dz) / size);
      velocity.x -= inward * dx;
      velocity.z -= inward * dz;
      return;
    }
    // Rectangular obstructions and intersections of multiple faces.
    // Stop at the boundary, even when running during a long frame.
    for (const axis of ['x', 'z'] as const) {
      const start = pos[axis],
        end = start + step[axis];
      if (end === start) continue;
      pos[axis] = end;
      if (!blocked(pos.x, pos.z)) continue;
      let free = start,
        solid = end;
      for (let j = 0; j < 13; j++) {
        pos[axis] = (free + solid) * 0.5;
        if (blocked(pos.x, pos.z)) solid = pos[axis];
        else free = pos[axis];
      }
      pos[axis] = free;
      velocity[axis] = 0;
    }
  };
}

const latch = 0.68;
const settled = 3.18;

export function arrival() {
  let door = 0,
    elapsed = 0;
  let entered = false;

  return function advance(dt: number, { atDoor, inside }: { atDoor: boolean; inside: boolean }) {
    const release = door === 0 && atDoor;
    const previousDoor = door;
    if (release || door > 0) door += dt;
    const settle = previousDoor < settled && door >= settled;
    const gap = stroke(door - 0.16, 2.04, settled - 0.16, 0.48);
    entered ||= inside;
    const before = elapsed - latch;
    if (entered && door > 0) elapsed += dt;
    const time = elapsed - latch;
    const shutter = before < 0 && time >= 0;
    const seated = before < travelTime && time >= travelTime;
    const edge = edgeAt(time);
    const opening = MathUtils.clamp((edge + well.radius) / (2 * well.radius), 0, 1);
    return { release, settle, shutter, seated, gap, edge, opening, entered, parked: time >= travelTime };
  };
}
