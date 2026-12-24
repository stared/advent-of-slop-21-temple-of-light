import { stroke } from './drive.ts';
import { depth, poolWidth, frontWidth, poolLength, frontBathX, westBank, southPaddle } from './wake.ts';

// The return pool has its own inlet and drain. The first valve feeds
// the two sunlit channels and the still bath opposite the analyzer.
export const returnArea = poolLength * frontWidth;
export const area = poolLength * (2 * poolWidth + frontWidth);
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
  x: -2.6,
  half: 0.315,
  z: -7.5,
  length: 3.12,
  tilt: (12.9 * Math.PI) / 180,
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

// A bank of small objectives intercepts the image of the silver insert
// immediately inside the submerged coping. One fibre group per objective.
export const intake = {
  x: westBank + 0.527,
  z: silver.z,
  width: 0.707,
  length: 3.22,
  collection: 0.72,
  coupling: 0.91,
  loss: 0.009,
  breakout: 0.028,
  diffuser: 0.84,
};
export const opal = {
  x: -frontBathX,
  z: southPaddle.z,
  radius: 0.09,
  fill: 24,
  ramp: 2.7,
};
export const drawStone = {
  x: -frontBathX + frontWidth / 2 + 0.76,
  z: opal.z,
  width: 1.21,
  length: 2.56,
};
export function onStone(x: number, z: number) {
  return Math.abs(x - drawStone.x) < drawStone.width / 2 && Math.abs(z - drawStone.z) < drawStone.length / 2;
}
export function tideHeight(phase: number) {
  return stroke(phase, depth, opal.fill, opal.ramp);
}
// Only the float at the first pool can supply pressure. A foot left on
// the lever opens the inlet as pressure arrives. Subsequent strokes
// require lifting the load and letting the valve seat in its detent.
export function tideValve() {
  let phase = 0,
    direction = 0,
    held = false,
    waiting = false;
  return (dt: number, x: number, z: number, ready: boolean, daylight = true) => {
    const down = onStone(x, z) && ready;
    const click = down && !held && !direction && !waiting;
    held = down;
    waiting ||= click;
    if (waiting && daylight) {
      direction = phase === 0 ? 1 : -1;
      waiting = false;
    }
    phase = Math.min(opal.fill, Math.max(0, phase + dt * direction));
    if (phase === 0 || phase === opal.fill) direction = 0;
    const height = tideHeight(phase);
    return {
      down: down || waiting,
      click,
      demand: waiting || direction !== 0,
      height,
      volume: returnArea * height,
    };
  };
}
