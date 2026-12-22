import { MathUtils, Vector3 } from 'three';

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

const latch = 0.9;
const narrow = 6.1;
const hold = 1.8;
const finish = 4.5;
const settled = 3.18;

export function arrival() {
  let door = 0,
    iris = 0,
    slide = 0;
  let entered = false,
    approached = false;

  return function advance(
    dt: number,
    { atDoor, inside, atBaths }: { atDoor: boolean; inside: boolean; atBaths: boolean },
  ) {
    const release = door === 0 && atDoor;
    const previousDoor = door;
    if (release || door > 0) door += dt;
    const settle = previousDoor < settled && door >= settled;
    const gap = 2.04 * MathUtils.smoothstep(door, 0.16, settled);

    // Latch each crossing once. A quick visitor can cross the next sill
    // while the mechanism is still finishing its previous movement.
    entered ||= inside;
    approached ||= atBaths;
    const previousIris = iris;
    if (entered && door >= settled) iris += Math.min(dt, door - settled);
    const shutter = previousIris < latch && iris >= latch;

    // First a small opening, then a short rest before the blades draw apart.
    const opening =
      0.12 * MathUtils.smootherstep(iris, latch, 1.7) + 0.88 * MathUtils.smoothstep(iris, 2.45, narrow);
    const ready = iris - narrow - hold;
    const shift = approached && ready > 0 && slide === 0;
    if (approached && ready > 0) slide += Math.min(dt, ready);
    const alignment = MathUtils.smootherstep(slide, 0, finish);
    return { release, settle, shutter, shift, gap, opening, alignment, entered };
  };
}
