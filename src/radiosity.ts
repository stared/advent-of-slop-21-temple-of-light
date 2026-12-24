import { Color, Vector3, Float32BufferAttribute, PlaneGeometry, BufferGeometry } from 'three';
import { dry } from './transport.ts';
import { hallMouth, domeMouth } from './westPlan.ts';
import type { Mason } from './vault.ts';

type Axis = 'x' | 'y' | 'z';
type Surface = {
  axis: Axis;
  u: Axis;
  v: Axis;
  at: number;
  sign: number;
  left: number;
  bottom: number;
  width: number;
  height: number;
  columns: number;
  rows: number;
  start: number;
  colour: number;
  source: number;
  part?: BufferGeometry;
};

// Precompute the diffuse response of the masonry to three independent
// distributions of incident light. At runtime the two doorways and the
// projection can change separately. All lengths are in metres.
export function enclosure(m: Mason) {
  const faces: Surface[] = [];
  let size = 0;
  function face(
    axis: Axis,
    at: number,
    sign: number,
    left: number,
    right: number,
    bottom: number,
    top: number,
    colour: number,
    kind: number,
    source = -1,
  ) {
    const u = axis === 'x' ? 'z' : 'x',
      v = axis === 'y' ? 'z' : 'y';
    const width = right - left,
      height = top - bottom;
    const step = height > 4 || width > 12 ? 1.12 : 0.64;
    const columns = Math.ceil(width / step),
      rows = Math.ceil(height / step);
    const f: Surface = {
      axis,
      at,
      sign,
      u,
      v,
      left,
      bottom,
      width,
      height,
      columns,
      rows,
      start: size,
      colour: new Color(colour).g,
      source,
    };
    size += columns * rows;
    faces.push(f);
    if (source === 0 || source === 1) return;
    const g = new PlaneGeometry(width, height, columns, rows);
    if (axis === 'x') g.rotateY(Math.PI / 2);
    if (axis === 'y') g.rotateX(-Math.PI / 2);
    const centre = new Vector3();
    centre[axis] = at;
    centre[u] = (left + right) * 0.5;
    centre[v] = (bottom + top) * 0.5;
    m.add(g, centre.x, centre.y, centre.z, colour, kind);
    f.part = m.parts.at(-1)!;
  }
  face(
    'x',
    hallMouth.x,
    -1,
    hallMouth.z - hallMouth.half,
    hallMouth.z + hallMouth.half,
    0,
    hallMouth.height,
    0,
    0,
    0,
  );
  face(
    'z',
    domeMouth.z,
    1,
    domeMouth.x - domeMouth.half,
    domeMouth.x + domeMouth.half,
    0,
    domeMouth.height,
    0,
    0,
    1,
  );

  function bake() {
    const patches: { p: Vector3; f: Surface; area: number }[] = [];
    for (const f of faces)
      for (let y = 0; y < f.rows; y++)
        for (let x = 0; x < f.columns; x++) {
          const p = new Vector3();
          p[f.axis] = f.at;
          p[f.u] = f.left + (f.width * (x + 0.5)) / f.columns;
          p[f.v] = f.bottom + (f.height * (y + 0.5)) / f.rows;
          patches.push({ p, f, area: (f.width * f.height) / (f.columns * f.rows) });
        }
    const a = new Vector3();
    // An inner return, jamb or lintel cuts the open segment. Outer
    // faces support the convex hull and can never be occluders.
    const blockers = faces.filter((f) => patches.some((b) => (b.p[f.axis] - f.at) * f.sign < -0.00001));
    function blocked(p: Vector3) {
      for (const f of blockers) {
        const t = (f.at - p[f.axis]) / a[f.axis];
        if (!(t > 1e-6 && t < 0.999999)) continue;
        const u = p[f.u] + a[f.u] * t - f.left;
        if (u < 0 || u > f.width) continue;
        const v = p[f.v] + a[f.v] * t - f.bottom;
        if (v >= 0 && v <= f.height) return true;
      }
      return false;
    }
    const response = new Float32Array(3 * size);
    const next = new Float32Array(response.length);
    // Reciprocal patch exchange, with a finite-area denominator at
    // contact. Only store links with a clear line of sight.
    const targets: number[] = [],
      weights: number[] = [],
      starts = [0];
    for (const { p, f, area } of patches) {
      let sum = 0;
      if (f.colour)
        for (let j = 0; j < size; j++) {
          const b = patches[j]!;
          const left = (b.p[f.axis] - p[f.axis]) * f.sign;
          if (left <= 0) continue;
          const right = (p[b.f.axis] - b.p[b.f.axis]) * b.f.sign;
          if (right <= 0) continue;
          a.subVectors(b.p, p);
          if (blocked(p)) continue;
          const r2 = a.lengthSq();
          const value =
            (b.area * left * right * Math.exp(-dry * Math.sqrt(r2))) /
            (r2 * (Math.PI * r2 + Math.max(b.area, area)));
          sum += value;
          targets.push(j * 3);
          weights.push(value);
        }
      if (sum > 1) for (let k = starts.at(-1)!; k < weights.length; k++) weights[k] = weights[k]! / sum;
      starts.push(targets.length);
    }
    // A unit patch of lit plaster supplies the diffuse return into
    // the room. Keep its direct image out of this diffuse basis.
    const radiosity = new Float32Array(response.length);
    for (let bounce = 0; bounce < 12; bounce++) {
      for (let j = 0; j < size; j++) {
        const f = patches[j]!.f;
        for (let c = 0; c < 3; c++)
          radiosity[3 * j + c] = response[3 * j + c]! * f.colour + Number(f.source === c);
      }
      for (let i = 0; i < size; i++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let k = starts[i]!; k < starts[i + 1]!; k++) {
          const j = targets[k]!,
            w = weights[k]!;
          x += w * radiosity[j]!;
          y += w * radiosity[j + 1]!;
          z += w * radiosity[j + 2]!;
        }
        next[i * 3] = x;
        next[i * 3 + 1] = y;
        next[i * 3 + 2] = z;
      }
      response.set(next);
    }
    function sample(f: Surface, u: number, v: number, to: Vector3) {
      const x = Math.max(0, Math.min(f.columns - 1, ((u - f.left) * f.columns) / f.width - 0.5));
      const y = Math.max(0, Math.min(f.rows - 1, ((v - f.bottom) * f.rows) / f.height - 0.5));
      const i = Math.floor(x),
        j = Math.floor(y);
      to.setScalar(0);
      for (let row = j; row <= Math.ceil(y); row++)
        for (let col = i; col <= Math.ceil(x); col++) {
          const w = (1 - Math.abs(x - col)) * (1 - Math.abs(y - row));
          const start = 3 * (f.start + row * f.columns + col);
          to.x += w * response[start]!;
          to.y += w * response[start + 1]!;
          to.z += w * response[start + 2]!;
        }
      return to;
    }
    const floors = faces.filter((f) => f.axis === 'y' && f.at === 0);
    function floorAt(x: number, z: number, to: Vector3) {
      const f = floors.find(
        (f) =>
          x >= f.left - 0.03 &&
          x <= f.left + f.width + 0.03 &&
          z >= f.bottom - 0.03 &&
          z <= f.bottom + f.height + 0.03,
      );
      return f ? sample(f, x, z, to) : to.setScalar(0);
    }
    const vertex = new Vector3(),
      result = new Vector3();
    for (const part of m.parts) {
      const pos = part.attributes.position!;
      const data = new Float32Array(3 * pos.count);
      const f = faces.find((f) => f.part === part);
      for (let i = 0; i < pos.count; i++) {
        vertex.fromBufferAttribute(pos, i);
        if (f) sample(f, vertex[f.u], vertex[f.v], result);
        else floorAt(vertex.x, vertex.z, result);
        result.toArray(data, i * 3);
      }
      part.setAttribute('exchange', new Float32BufferAttribute(data, 3));
    }
    return floorAt;
  }
  return { face, bake };
}
