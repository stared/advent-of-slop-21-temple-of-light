import { Vector3 } from 'three';
import { observer } from './grating.ts';

// Type I BBO. The pump is extraordinary, both daughters ordinary.
// Vacuum wavelengths are micrometres, wave vectors cycles per micrometre.
export const pump = 0.405;
export const daughter = 2 * pump;
export const thickness = 1000;
export const imageRadius = 5.5;
export const siteSigma = 0.055;
// Each arm measures propagation angle and wavelength. Rectify both
// to the same transverse momentum scale (metres per cycle/µm) for
// display. The optical axes and the zero of the replay coincide.
export const scale = 29.2;
export const windowNm = [475, 684] as const;
const lower = (daughter * 1000) / windowNm[1] - 1;
const upper = (daughter * 1000) / windowNm[0] - 1;
export const pumpWaist = 65;
export const spread = 1 / (4 * Math.PI * pumpWaist);

// Transverse 1/e² radius, with a waist in the crystal. The units of
// the source model are micrometres. Room geometry uses metres.
export const waistMetres = pumpWaist * 1e-6;
export const divergence = pump / (Math.PI * pumpWaist);
export function pumpRadius(fromWaist: number) {
  return Math.hypot(waistMetres, fromWaist * divergence);
}
// Tamošauskas et al. (2018), including the infrared idler band.
export function indices(wavelength: number) {
  const u = wavelength * wavelength;
  return {
    ordinary: Math.sqrt(
      1 + (0.90291 * u) / (u - 0.003926) + (0.83155 * u) / (u - 0.018786) + (0.76536 * u) / (u - 60.01),
    ),
    extraordinary: Math.sqrt(
      1 + (1.151075 * u) / (u - 0.007142) + (0.21803 * u) / (u - 0.02259) + (0.656 * u) / (u - 263),
    ),
  };
}
const np = indices(pump);
const nd = indices(daughter).ordinary;
export const cut = Math.asin(
  Math.sqrt((nd ** -2 - np.ordinary ** -2) / (np.extraordinary ** -2 - np.ordinary ** -2)),
);
export const pumpK = 1 / (pump * Math.hypot(Math.cos(cut) / np.ordinary, Math.sin(cut) / np.extraordinary));

// Equal and opposite transverse momenta generally correspond to
// different angles in air because sin(theta) = lambda * q.
export function conjugates(detuning: number) {
  const signal = daughter / (1 + detuning),
    idler = daughter / (1 - detuning);
  const a = indices(signal).ordinary / signal,
    b = indices(idler).ordinary / idler;
  return { signal, idler, a, b };
}
export function mismatch(a: number, b: number, q2: number) {
  return Math.sqrt(a * a - q2) + Math.sqrt(b * b - q2) - pumpK;
}
export function phaseWeight(error: number) {
  const x = Math.PI * thickness * error;
  return Math.abs(x) < 1e-8 ? 1 : (Math.sin(x) / x) ** 2;
}
export function transverse(a: number, b: number, error = 0) {
  // Solve the wave-vector triangle for q² at a given longitudinal error.
  const k = pumpK + error;
  const z = (k * k + a * a - b * b) / (2 * k);
  return a * a - z * z;
}
export function angleInAir(lambda: number, q: number) {
  return Math.asin(lambda * q);
}

export type Mode = { signal: number; idler: number; q: number; weight: number };
export type Spot = { x: number; y: number; lambda: number };
export type Pair = { a: Spot; b: Spot; count: number };

// A quadrature of the joint distribution, uniform in frequency, with
// detuning measured from degeneracy. Integrate in longitudinal mismatch,
// including the Jacobian for transverse area d²q = pi d(q²). The passband
// and collection stop are shared by both arms of the instrument.
export function modes() {
  const table: Mode[] = [];
  let total = 0;
  for (let i = 0; i < 320; i++) {
    const d = lower + ((i + 0.5) * (upper - lower)) / 320;
    const { signal, idler, a, b } = conjugates(d);
    for (let j = -80; j < 80; j++) {
      const error = (j + 0.5) / (8 * thickness);
      const q2 = transverse(a, b, error);
      if (q2 <= 0) continue;
      const q = Math.sqrt(q2);
      // Both collectors must admit the pair, including the infrared arm.
      if (q * idler > 0.5 || q * signal > 0.1 || scale * q + 5 * scale * spread > imageRadius) continue;
      const za = Math.sqrt(a * a - q2),
        zb = Math.sqrt(b * b - q2);
      const jacobian = (2 * za * zb) / (za + zb);
      const weight = phaseWeight(error) * jacobian * (1 - d * d);
      total += weight;
      table.push({ signal, idler, q, weight: total });
    }
  }
  for (const mode of table) mode.weight /= total;
  return table;
}
function choose(table: Mode[], u: number) {
  let a = 0,
    b = table.length - 1;
  while (a < b) {
    const i = (a + b) >> 1;
    if (table[i]!.weight < u) a = i + 1;
    else b = i;
  }
  return table[a]!;
}

// One temporal mode per sampled cell. The two arms have the same
// geometric occupation. A Gaussian pump gives a finite spread to the
// sum of the transverse momenta. Display a replay of paired detections.
export function pairSource(table: Mode[], random = Math.random) {
  return (occupation: number): Pair => {
    const { signal, idler, q } = choose(table, random());
    const theta = 2 * Math.PI * random();
    const phi = 2 * Math.PI * random();
    // Truncate the two-dimensional Gaussian at five standard deviations.
    const delta = spread * Math.sqrt(-2 * Math.log1p(-random() * (1 - Math.exp(-12.5))));
    const dx = delta * Math.cos(phi),
      dy = delta * Math.sin(phi);
    const u = q * Math.cos(theta),
      v = q * Math.sin(theta);
    function point(lambda: number, x: number, y: number) {
      return { x: x * scale, y: y * scale, lambda };
    }
    const count = Math.floor(-Math.log1p(-random()) / Math.log1p(1 / occupation));
    return { a: point(signal, u + dx, v + dy), b: point(idler, -u + dx, -v + dy), count };
  };
}

// Light energy per photon varies as 1/lambda. Keep signed linear RGB
// until after superposing the different spectra incident on a pixel.
export function colour(lambda: number) {
  if (lambda >= daughter) return new Vector3();
  return observer(1000 * lambda).multiplyScalar(daughter / lambda);
}
export function meanImage(table: Mode[], bins: number) {
  const data = Array.from({ length: bins }, () => new Vector3());
  const step = imageRadius / bins;
  let previous = 0;
  // Model the angular resolution of a site with a Gaussian point spread.
  const sigma = Math.hypot(siteSigma, scale * spread);
  for (const mode of table) {
    const mass = mode.weight - previous;
    previous = mode.weight;
    const lambda = mode.signal;
    const radius = scale * mode.q;
    const rgb = colour(lambda).multiplyScalar(mass);
    const low = Math.max(0, Math.floor((radius - 4 * sigma) / step));
    const high = Math.min(bins, Math.ceil((radius + 4 * sigma) / step));
    // Angular integral of a circular Gaussian, evaluated over a
    // limited arc for rings much larger than the point spread.
    const span = Math.min(Math.PI, (5 * sigma) / Math.max(radius, sigma));
    for (let j = low; j < high; j++) {
      const r = (j + 0.5) * step;
      let sum = 0;
      for (let k = 0; k < 12; k++) {
        const a = (span * (k + 0.5)) / 12;
        const d2 = (r - radius) ** 2 + 2 * r * radius * (1 - Math.cos(a));
        sum += Math.exp(-d2 / (2 * sigma * sigma));
      }
      data[j]!.addScaledVector(
        rgb,
        (((sum * span) / (12 * Math.PI)) * imageRadius ** 2) / (2 * sigma * sigma),
      );
    }
  }
  return data;
}
