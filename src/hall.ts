import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const obstacles: [number, number, number, number][] = [];
const concrete = 0x9a9386,
  basalt = 0x41444a,
  bronze = 0xbc8040,
  iron = 0x323336;
const warm = 0xffac55,
  cold = 0x85e2ff;
const parts: T.BufferGeometry[] = [];
function add(g: T.BufferGeometry, x: number, y: number, z: number, c: number, kind = 0) {
  const geo = g.index ? g.toNonIndexed() : g;
  const count = geo.attributes.position!.count,
    a = new Float32Array(count * 4),
    col = new T.Color(c);
  for (let i = 0; i < count; i++) a.set([col.r, col.g, col.b, kind], i * 4);
  geo.setAttribute('finish', new T.BufferAttribute(a, 4));
  parts.push(geo.translate(x, y, z));
}
function box(x: number, y: number, z: number, w: number, h: number, d: number, c = concrete, k = 0, r = 0) {
  add(new T.BoxGeometry(w, h, d).rotateZ(r), x, y, z, c, k);
}
function ring(
  x: number,
  y: number,
  z: number,
  r: number,
  width: number,
  c: number,
  k = 1,
  horizontal = false,
) {
  const g = new T.RingGeometry(r - width, r, 192);
  if (horizontal) g.rotateX(-Math.PI / 2);
  add(g, x, y, z, c, k);
}
function batch(mat: T.Material) {
  const mesh = new T.Mesh(mergeGeometries(parts), mat);
  parts.length = 0;
  return mesh;
}
const tau = 2 * Math.PI;
export function build(mat: T.Material) {
  const hall = new T.Scene();
  box(0, 15.1, 0, 30, 0.2, 38, basalt, 5);
  // A low service passage, sunk through the thick south wall.
  box(0, 9.3, 19.5, 30, 11.4, 1);
  box(0, 3.8, 29, 5.6, 0.4, 20, basalt);
  box(0, 1.8, 39, 5.6, 3.6, 0.35, basalt);
  for (const s of [-1, 1]) {
    box(s * 8.46, 1.8, 19.5, 13.08, 3.6, 1);
    box(s * 2.7, 1.8, 29, 0.4, 3.6, 20);
    box(s * 2.37, 0.19, 29, 0.26, 0.38, 20, basalt);
    box(s * 2.24, 0.39, 29, 0.06, 0.025, 20, bronze, 1);
    box(s * 1.25, 0.004, 29, 0.03, 0.008, 20, bronze, 1);
    // Cable runs with ferrules under each lintel.
    for (let i = 0; i < 4; i++) {
      const x = s * (1.17 + 0.162 * i);
      add(
        new T.CylinderGeometry(0.067, 0.067, 19, 16).rotateX(Math.PI / 2),
        x,
        3.38,
        29.45,
        i === 1 ? bronze : iron,
        1,
      );
      for (let z = 20; z < 39; z += 3)
        add(new T.CylinderGeometry(0.08, 0.08, 0.105, 16).rotateX(Math.PI / 2), x, 3.38, z, basalt, 1);
    }
    for (let z = 20; z < 39; z += 3) {
      box(s * 2.31, 1.55, z, 0.42, 3.1, 0.55, basalt);
      box(s * 2.1, 1.45, z, 0.04, 2.9, 0.27, iron, 1);
      box(s * 2.07, 1.45, z, 0.034, 2.9, 0.032, bronze, 1);
      box(s * 1.85, 2.92, z, 0.9, 0.42, 0.55, basalt, 0, (-s * Math.PI) / 4);
      box(s * 2.1, 0.32, z, 0.32, 0.64, 0.65, iron, 1);
      for (const y of [0.14, 0.27, 0.4, 0.53]) box(s * 1.932, y, z, 0.027, 0.039, 0.41, warm, 7);
      box(s * 2.48, 1.8, z + 1.5, 0.05, 2.73, 1.72, basalt);
      for (let j = -5; j <= 5; j++) box(s * 2.416, 1.8, z + 1.5 + j * 0.14, 0.12, 2.68, 0.04, iron, 1);
    }
  }
  for (let z = 20; z < 39; z += 3) {
    box(0, 3.37, z, 5, 0.46, 0.56, basalt);
    box(0, 3.13, z, 3.5, 0.025, 0.11, iron, 1);
    if (z === 23 || z === 32) {
      box(0, 3.09, z, 1.3, 0.09, 0.29, iron, 1);
      box(0, 3.04, z, 1.15, 0.016, 0.105, cold, 7);
      for (let i = -5; i <= 5; i++) box(i * 0.102, 3.02, z, 0.017, 0.024, 0.165, iron, 1);
    }
  }
  for (const s of [-1, 1]) {
    box(15.1 * s, 7.5, 0, 0.2, 15, 38);
    for (const z of [-17, -12, -6.95, 6.95, 12, 17]) {
      const x = 7 * s;
      obstacles.push([x, z, 1.05, 1.12]);
      box(x, 7.5, z, 1.76, 15, 1.9);
      for (const f of [-1, 1]) {
        box(x, 7.5, z + f * 0.97, 1.32, 15, 0.09, basalt);
        for (let i = -3; i <= 3; i++) box(x + i * 0.18, 7.5, z + f * 1.04, 0.105, 15, 0.15);
        box(x + f * 0.9, 7.5, z, 0.1, 15, 0.32, iron, 1);
        box(x + f * 0.96, 1.65, z, 0.025, 2.4, 0.046, warm, 2);
      }
      for (const y of [0.23, 13.8, 14.62]) {
        box(x, y, z, 2.1, 0.45, 2.24, basalt);
        box(x, y + 0.21, z, 2.12, 0.025, 2.26, bronze, 1);
      }
      box(0, 14.54, z, 30, 0.9, 1, basalt);
      box(0, 14.06, z, 30, 0.08, 0.32, iron, 1);
      box(13.9 * s, 7.5, z, 2.2, 15, 1);
      obstacles.push([13.9 * s, z, 1.1, 0.5]);
    }
    // A maintenance gallery runs around the outer walls.
    box(s * 13.85, 5.9, 0, 2.3, 0.24, 38, basalt);
    for (let i = -18; i <= 18; i += 2) box(s * 12.76, 6.53, i, 0.055, 1.05, 0.055, iron, 1);
    for (const y of [6.45, 7.04]) box(s * 12.76, y, 0, 0.055, 0.05, 38, bronze, 1);
    for (let i = -18; i <= 18; i += 3) {
      box(s * 14.77, 10.5, i, 0.45, 9, 0.33, basalt);
      box(s * 14.66, 9.3, i + 1.5, 0.15, 6, 0.1, cold, 2);
      if (Math.abs(i) > 5) box(s * 14.91, 2.8, i + 1.5, 0.12, 4, 0.065, warm, 2);
    }
    for (let i = 0; i < 5; i++) {
      const x = s * (6.4 + i * 1.8);
      box(x, 7.5, -18.48, 0.88, 15, 0.96, basalt);
      box(x, 6, -17.98, 0.058, 11, 0.05, cold, 2);
    }
    for (const z of [-15, -9, 9, 15]) {
      box(s * 5.15, 0.12, z, 0.36, 0.24, 0.36, iron, 1);
      box(s * 5.15, 0.25, z, 0.24, 0.025, 0.24, warm, 2);
      obstacles.push([s * 5.15, z, 0.18, 0.18]);
    }
  }
  // Nested machined annuli framing the vertical mirror.
  for (let i = 0; i < 7; i++) {
    const r = 4.72 + i * 0.164;
    const face = -18.6 + i * 0.044;
    ring(0, 5.45, face, r, 0.17, i % 2 ? iron : bronze);
    const rim = new T.CylinderGeometry(r - 0.17, r - 0.17, 0.39, 192, 1, true).rotateX(-Math.PI / 2);
    rim.scale(-1, 1, 1);
    add(rim, 0, 5.45, face - 0.195, iron, 1);
    ring(0, 5.45, -18.595 + i * 0.044, r, 0.018, i === 1 ? warm : bronze, i === 1 ? 2 : 1);
  }
  for (let i = 0; i < 144; i++) {
    const a = (tau * i) / 144;
    box(
      -5.27 * Math.sin(a),
      5.45 + 5.27 * Math.cos(a),
      -18.27,
      0.042,
      i % 6 ? 0.24 : 0.58,
      0.14,
      i % 6 ? bronze : warm,
      i % 6 ? 1 : 2,
      a,
    );
  }
  for (let i = -24; i <= 24; i++) {
    if (Math.abs(i) < 5) continue;
    const h = 10 - 4 * Math.cos(i * 0.32);
    box(i * 0.54, h / 2, 18.64, 0.42, h, 0.7, basalt);
    box(i * 0.54, h / 2, 18.245, 0.108, h - 0.4, 0.04, warm, 2);
  }
  // Shadow theatre. Three small sources share one patch of lime plaster.
  box(-14.96, 2.6, 0, 0.12, 5.2, 10.4, 0xe9e5d8);
  for (let i = -1; i <= 1; i++) {
    const z = i * 1.45;
    box(-8, 0.66, z, 0.085, 1.32, 0.085, iron, 1);
    box(-8, 1.32, z, 0.36, 0.34, 0.34, basalt);
    box(-8.19, 1.32, z, 0.035, 0.15, 0.15, [0xff2911, 0x24ff51, 0x295aff][i + 1]!, 2);
    obstacles.push([-8, z, 0.18, 0.18]);
  }
  // Offset banks of brass fins in front of a luminous wall.
  box(14.86, 2.84, 0, 0.24, 5.6, 10.8, cold, 2);
  for (const x of [13.95, 11.55]) {
    for (let i = -25; i <= 25; i++) box(x, 2.9, i * 0.214, 0.095, 5.8, 0.127, bronze, 1);
    obstacles.push([x, 0, 0.055, 5.42]);
    for (const y of [0.08, 5.72]) box(x, y, 0, 0.3, 0.16, 10.85, iron, 1);
  }
  // Flush horizontal mirror and surveying marks in the stone.
  for (const r of [1.32, 1.39, 2.55, 3.98, 4.08, 4.64, 4.68])
    ring(0, 0.003, 0, r, r === 1.32 ? 0.12 : 0.024, bronze, 1, true);
  for (let i = 0; i < 120; i++) {
    const a = (tau * i) / 120;
    add(
      new T.BoxGeometry(0.025, 0.003, i % 5 ? 0.092 : 0.32).rotateY(a),
      4.34 * Math.sin(a),
      0.002,
      4.34 * Math.cos(a),
      bronze,
      1,
    );
  }
  for (const x of [-4.08, 4.08])
    for (const s of [-1, 1]) box(x, 0.002, s * 10.7, 0.025, 0.003, 16.4, bronze, 1);
  for (const r of [2.67, 2.77, 3.04, 3.12]) {
    add(new T.TorusGeometry(r, 0.052, 10, 160).rotateX(-Math.PI / 2), 9.3, 14.946, 0, bronze, 1);
  }
  // A pale ceiling insert on the specular return, clear of the gallery.
  for (const r of [1.4, 1.52, 1.89]) {
    add(new T.TorusGeometry(r, 0.046, 8, 128).rotateX(-Math.PI / 2), -9.3, 14.95, 0, bronze, 1);
  }
  for (let i = 0; i < 48; i++) {
    const a = (tau * i) / 48;
    add(
      new T.BoxGeometry(0.045, 0.07, i % 4 ? 0.12 : 0.29).rotateY(a),
      -9.3 + 1.7 * Math.sin(a),
      14.96,
      1.7 * Math.cos(a),
      bronze,
      1,
    );
  }
  const architecture = batch(mat);
  hall.add(architecture);
  box(0, -0.11, 0, 30, 0.22, 38, 0x676863, 3);
  box(0, -0.11, 29, 5, 0.22, 20, 0x53585a, 3);
  const floor = batch(mat);
  box(0, 7.5, -19.1, 30, 15, 0.2);
  add(new T.CircleGeometry(4.59, 192), 0, 5.45, -18.61, 0xffffff, 4);
  const wall = batch(mat);
  hall.add(floor, wall);
  const doors = [-1, 1].map((s) => {
    box(s * 0.972, 1.8, 19.49, 1.94, 3.6, 0.31, iron, 8);
    for (let i = 0; i < 10; i++) box(s * (0.19 + i * 0.18), 1.8, 19.665, 0.042, 3.59, 0.04, basalt, 1);
    box(s * 0.065, 1.8, 19.68, 0.075, 3.6, 0.07, bronze, 1);
    box(s * 0.013, 1.8, 19.714, 0.015, 3.6, 0.01, warm, 7);
    for (const [r, w, z, c, k] of [
      [1.36, 0.1, 19.72, iron, 1],
      [1.29, 0.018, 19.73, bronze, 1],
      [1.09, 0.22, 19.74, bronze, 1],
      [1.05, 0.145, 19.75, iron, 1],
      [0.96, 0.053, 19.76, warm, 2],
      [0.86, 0.84, 19.77, basalt, 8],
      [0.31, 0.04, 19.78, bronze, 1],
    ] as const) {
      add(new T.RingGeometry(r - w, r, 96, 1, (-s * Math.PI) / 2 + 0.011, Math.PI - 0.022), 0, 1.71, z, c, k);
    }
    for (let i = 0; i < 31; i++) {
      const a = (s * (i + 0.5) * Math.PI) / 31;
      box(
        1.175 * Math.sin(a),
        1.71 + 1.175 * Math.cos(a),
        19.75,
        0.024,
        i % 5 ? 0.046 : 0.14,
        0.04,
        bronze,
        1,
        -a,
      );
    }
    const leaf = batch(mat);
    hall.add(leaf);
    return leaf;
  });
  return { hall, architecture, floor, wall, doors };
}

export function visitor(mat: T.Material) {
  const person = new T.Group();
  add(new T.CylinderGeometry(0.215, 0.32, 0.94, 8), 0, 0.87, 0, 0x362e28, 6);
  box(0, 1.31, 0, 0.51, 0.28, 0.28, iron, 6);
  for (const s of [-1, 1]) {
    box(0.26 * s, 1.08, 0, 0.123, 0.68, 0.19, basalt, 6);
    box(0.26 * s, 0.82, 0, 0.13, 0.06, 0.2, bronze, 1);
  }
  box(0, 1.63, 0, 0.39, 0.39, 0.34, iron, 6);
  box(0, 1.63, -0.173, 0.43, 0.43, 0.04, bronze, 1);
  box(0, 1.63, -0.19, 0.41, 0.41, 0.02, 0xfff9e3, 6);
  box(0, 1.37, -0.15, 0.42, 0.045, 0.04, bronze, 1);
  box(0, 1.18, -0.21, 0.04, 0.32, 0.025, bronze, 1);
  for (const s of [-1, 1]) box(0.094 * s, 1.65, -0.205, 0.044, 0.115, 0.015, iron, 6);
  person.add(batch(mat));
  const legs = [-1, 1].map((s) => {
    box(s * 0.105, -0.32, 0, 0.145, 0.63, 0.162, iron, 6);
    box(s * 0.105, -0.625, -0.042, 0.16, 0.11, 0.26, basalt, 6);
    const leg = batch(mat);
    leg.position.y = 0.69;
    person.add(leg);
    return leg;
  });
  return { person, legs };
}
