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
