import * as T from 'three';
import { sunlight } from './eclipse.ts';

// A transmission grating on a horizontal roof. Lines run north-south.
// The only propagating orders from 380 to 740 nm are 0 and +1.
export const roof = { x: 32, y: 22, z: -44.5, width: 0.86, length: 14, period: 490 };
export const eastWall = 56;
export const low = 380,
  high = 740;
export const incidence = 0.62 / Math.hypot(1, 0.62);
export const exitSine = (wavelength: number, order = 1, sun = incidence) =>
  (order * wavelength) / roof.period - sun;

export function land(wavelength: number, order = 1, source = roof.x) {
  const u = exitSine(wavelength, order);
  if (Math.abs(u) >= 1) return null;
  const tangent = u / Math.sqrt(1 - u * u);
  const x = source + roof.y * tangent;
  if (x <= eastWall) return { x, y: 0 };
  return { x: eastWall, y: roof.y - (eastWall - source) / tangent };
}

// Piecewise Gaussian fits to the 1931 2° observer. Wyman, Sloan & Shirley,
// JCGT 2(2), Eq. 4. Integrate before clipping to a monitor's colour gamut.
export function observer(lambda: number) {
  function lobe(centre: number, left: number, right: number) {
    const d = (lambda - centre) * (lambda < centre ? left : right);
    return Math.exp(-0.5 * d * d);
  }
  const X =
    0.362 * lobe(442, 0.0624, 0.0374) +
    1.056 * lobe(599.8, 0.0264, 0.0323) -
    0.065 * lobe(501.1, 0.049, 0.0382);
  const Y = 0.821 * lobe(568.8, 0.0213, 0.0247) + 0.286 * lobe(530.9, 0.0613, 0.0322);
  const Z = 1.217 * lobe(437, 0.0845, 0.0278) + 0.681 * lobe(459, 0.0385, 0.0725);
  return new T.Vector3(
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  );
}

// At a point in the hall the two edges of the aperture bound a continuous
// interval of wavelengths. Two lookups in this integral evaluate the band.
export function spectralIntegral() {
  const data = new Float32Array((high - low + 1) * 4);
  const accum = new T.Vector3();
  for (let i = 1; i <= high - low; i++) {
    const lambda = low + i - 0.5;
    const daylight = ((550 / lambda) ** 5 * Math.expm1(2492 / 550)) / Math.expm1(2492 / lambda);
    accum.addScaledVector(observer(lambda), daylight);
    accum.toArray(data, i * 4);
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i]! /= accum.x;
    data[i + 1]! /= accum.y;
    data[i + 2]! /= accum.z;
  }
  return data;
}

// Every point on the visible crescent changes the incidence angle.
// Convolve the antiderivative with the corresponding wavelength shifts.
export function solarSpectrum() {
  const source = spectralIntegral();
  const data = new Float32Array(source.length);
  for (const s of sunlight) {
    const shift = roof.period * (s.x / Math.hypot(s.x, 1, s.y) - incidence);
    for (let j = 0; j <= high - low; j++) {
      const sample = T.MathUtils.clamp(j + shift, 0, high - low);
      const a = Math.min(Math.floor(sample), high - low - 1);
      for (let channel = 0; channel < 3; channel++) {
        const i = 4 * a + channel;
        data[4 * j + channel]! += T.MathUtils.lerp(source[i]!, source[i + 4]!, sample - a) / sunlight.length;
      }
    }
  }
  return data;
}

export function spectrum() {
  const table = new T.DataTexture(solarSpectrum(), high - low + 1, 1, T.RGBAFormat, T.FloatType);
  table.needsUpdate = true;
  return table;
}

// Integrate the same spectrum used for direct light into strips for the
// diffuse return. Split exactly where the order leaves the floor for the
// wall. Keep signed RGB until the contributions are summed.
export function spectralStrips() {
  const data = solarSpectrum();
  const edge =
    low +
    Math.round(roof.period * (incidence + (eastWall - roof.x) / Math.hypot(eastWall - roof.x, roof.y)) - low);
  const patches: T.Vector4[] = [],
    energy: T.Vector3[] = [];
  for (const [lo, hi] of [
    [low, edge],
    [edge, high],
  ] as const) {
    const count = Math.ceil((hi - lo) / 25);
    for (let i = 0; i < count; i++) {
      const left = lo + Math.round(((hi - lo) * i) / count),
        right = lo + Math.round(((hi - lo) * (i + 1)) / count);
      const a = land(left)!,
        b = land(right)!,
        centre = land((left + right) * 0.5)!;
      const width = Math.hypot(b.x - a.x, b.y - a.y);
      patches.push(new T.Vector4(centre.x, centre.y, width, centre.y > 0 ? 1 : 0));
      energy.push(
        new T.Vector3()
          .fromArray(data, 4 * (right - low))
          .sub(new T.Vector3().fromArray(data, 4 * (left - low))),
      );
    }
  }
  return { patches, energy };
}
