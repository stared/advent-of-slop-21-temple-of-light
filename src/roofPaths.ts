import * as T from 'three';
import { roof, eastWall } from './grating.ts';

// Integrate the same trilinearly filtered field seen by the camera.
// An outgoing order stays in a plane of constant z. Split at the
// sample centres, where the bilinear interpolation changes cells.
// Within one cell density along the line is at most quadratic, so
// Simpson's rule integrates it exactly. Only the weights are static.
export function pathWeights(x: number, y: number, w: number, h: number) {
  const edges = new Set([0, 1]);
  const dx = ((roof.x - 16) * w) / (eastWall - 16) - 0.5 - x;
  const dy = h - 0.5 - y;
  for (const [a, d, n] of [
    [x, dx, w],
    [y, dy, h],
  ] as const) {
    if (Math.abs(d) < 1e-10) continue;
    for (let i = 0; i < n; i++) {
      const t = (i - a) / d;
      if (t > 0 && t < 1) edges.add(t);
    }
  }
  const weights = new Map<number, number>();
  function add(t: number, scale: number) {
    const u = T.MathUtils.clamp(x + dx * t, 0, w - 1);
    const v = T.MathUtils.clamp(y + dy * t, 0, h - 1);
    const left = Math.min(w - 2, Math.floor(u)),
      bottom = Math.min(h - 2, Math.floor(v));
    const a = u - left,
      b = v - bottom;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const cell = left + i + w * (bottom + j);
        const weight = scale * (i ? a : 1 - a) * (j ? b : 1 - b);
        if (weight > 0) weights.set(cell, (weights.get(cell) ?? 0) + weight);
      }
  }
  let start = 0;
  for (const end of [...edges].sort((a, b) => a - b)) {
    if (end === start) continue;
    const step = (end - start) / 6;
    add(start, step);
    add((start + end) / 2, 4 * step);
    add(end, step);
    start = end;
  }
  return weights;
}

// Include both boundary faces. In depth only the slices intersecting
// the grating and the penumbra can receive direct light from above.
export const slices = 22;
export function roofPaths(mist: Uint8Array, w: number, h: number, d: number) {
  const area = (w + 1) * (h + 1);
  const data = new Uint8Array(2 * area * slices);
  const texture = new T.Data3DTexture(data, w + 1, h + 1, slices);
  texture.format = T.RGFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.unpackAlignment = 1;
  const starts = new Uint32Array(area + 1),
    indices: number[] = [],
    scales: number[] = [];
  for (let i = 0; i < area; i++) {
    const weights = pathWeights((i % (w + 1)) - 0.5, Math.floor(i / (w + 1)) - 0.5, w, h);
    for (const [index, scale] of weights) {
      indices.push(2 * index + 1);
      scales.push(scale);
    }
    starts[i + 1] = indices.length;
  }
  const taps = Uint16Array.from(indices),
    weight = Float32Array.from(scales);
  function update() {
    for (let k = 0; k < slices; k++) {
      const offset = 2 * (k + (d - slices) / 2) * w * h;
      for (let i = 0; i < area; i++) {
        let sum = 0;
        const end = starts[i + 1]!;
        for (let j = starts[i]!; j < end; j++) sum += mist[offset + taps[j]!]! * weight[j]!;
        const p = 2 * (i + k * area);
        data[p] = data[p + 1]!;
        data[p + 1] = Math.round(sum);
      }
    }
    texture.needsUpdate = true;
  }
  return { texture, update };
}

export const fromSlit = `
uniform highp sampler3D roofDepth;
float roofPath(vec3 q){
  vec3 size=vec3(textureSize(roofDepth,0));
  vec2 uv=(q.xy-vec2(16.,0.))/vec2(${eastWall - 16}.,${roof.y}.)*(size.xy-1.)+.5;
  float slice=(q.z-slit.z)/.75+.5*size.z;
  vec2 liquid=textureLod(roofDepth,vec3(uv,slice)/size,0.).rg;
  return exp(-length(q.xy-slit.xy)*(dry+mist*mix(liquid.x,liquid.y,cloudBlend)));
}
`;
