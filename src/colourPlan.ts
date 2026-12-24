import { arcLength } from './fibre.ts';
import { Vector3, Matrix3 } from 'three';
import { low, high, land, incidence, roof, solarSpectrum } from './grating.ts';
import { dry } from './transport.ts';

export const screenRadius = 1.37;
export const screenX = -14.9,
  screenY = 2.06;
export const sourceX = -8.2,
  sourceY = 1.32,
  separation = 1.94;
export const stageX = 49.45,
  stageZ = -31.4;
export function theatrePoint(x: number, y: number, z: number) {
  return new Vector3(stageX + z, y, stageZ - x);
}
export const stands = [-1, 0, 1].map((i) => theatrePoint(sourceX, sourceY, i * separation));
export const screen = theatrePoint(screenX, screenY, 0);

// The outer lips project inward as the barrels turn. Keep a clear
// route past both the flared front ring and the smaller rear collar.
export const barrel = {
  pivot: 0.026,
  front: 0.301,
  radius: 0.282,
  lip: 0.011,
  back: 0.351,
  collar: 0.16,
  thickness: 0.039,
};
export const housings = stands.map((p) => {
  const axis = screen.clone().sub(p).normalize();
  const bounds = new Vector3(Math.hypot(axis.y, axis.z), 0, Math.hypot(axis.y, axis.x));
  const low = new Vector3(-0.275, 0, -0.305),
    high = new Vector3(0.275, 0, 0.115);
  function include(at: number, r: number, pad: number) {
    const c = axis.clone().multiplyScalar(at);
    c.z -= barrel.pivot;
    const edge = bounds.clone().multiplyScalar(r).addScalar(pad);
    low.min(c.clone().sub(edge));
    high.max(c.clone().add(edge));
  }
  include(barrel.front, barrel.radius, barrel.lip);
  include(-barrel.back, barrel.collar, barrel.thickness / 2);
  return { low: low.add(p), high: high.add(p) };
});

export const inletZ = -41.5;
export const radius = 0.49;
export const bands = [466, 534, 606];
export const inlets = bands.map((lambda) => land(lambda)!.x);
const azimuth = (x: number) => x / Math.hypot(x, roof.y);
const table = solarSpectrum();
// Same convolved antiderivative as the floor shader. Preserve negative
// display primaries until after the three spectra have been added.
function integrated(x: number) {
  const wavelength = (incidence + azimuth(x - roof.x)) * roof.period;
  const offset = Math.max(0, Math.min(wavelength - low, high - low));
  const i = Math.min(high - low - 1, Math.floor(offset));
  return new Vector3().fromArray(table, i * 4).lerp(new Vector3().fromArray(table, 4 * i + 4), offset - i);
}
export function localBand(x: number) {
  return integrated(x + roof.width / 2).sub(integrated(x - roof.width / 2));
}
export const illumination = 10.1;
// Of the light lost per metre, part scatters through the glass and
// the rest is absorbed. The neutral stops sit at the collector end.
export const delivery = 0.9;
export const colourCable = { loss: 0.008, scatter: 0.006, core: 0.01, depth: 0.065 };
export const cableSpan = stageZ - sourceX - inletZ;
export const colourRuns = stands.map(
  (p, i) => arcLength(cableSpan, p.x - inlets[i]!) + sourceY + colourCable.depth,
);
export const survival = colourRuns.map((d) => Math.exp(-colourCable.loss * d));
// Integrate across each circular pickup, including the distance from
// the grating. Neutral stops can attenuate the brighter paths only.
export const incident = inlets.map((x) => {
  const flux = new Vector3();
  const dx = (2 * radius) / 256;
  for (let i = 0; i < 256; i++) {
    const u = (i + 0.5) * dx - radius;
    const chord = 2 * Math.sqrt(radius * radius - u * u);
    const dist = Math.hypot(roof.y, x + u - roof.x);
    flux.addScaledVector(localBand(x + u), chord * dx * illumination * Math.exp(-dry * dist));
  }
  return flux;
});
const response = new Matrix3().fromArray(incident.flatMap((c) => c.toArray()));
const weights = new Vector3(1, 1, 1).applyMatrix3(response.invert());
const whiteFlux = Math.min(...weights.toArray().map((w, i) => (delivery * survival[i]!) / w));
export const stops = weights.multiplyScalar(whiteFlux).toArray();
export const outputs = incident.map((flux, i) => flux.clone().multiplyScalar(stops[i]!));

// The field stop has a smooth edge in slope coordinates. Integrate
// 2πr(1-smoothstep(inner,outer,r)) dr exactly on the unit-distance plane.
export const field = { inner: 0.137, outer: 0.178, pupil: 0.15 };
const roll = field.outer - field.inner;
export const fieldArea = Math.PI * (field.inner * field.outer + 0.3 * roll * roll);
