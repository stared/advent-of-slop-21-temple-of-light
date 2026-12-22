import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const obstacles: [number, number, number, number][] = [];
const concrete = 0x9a9386,
  basalt = 0x41444a,
  bronze = 0xbc8040,
  iron = 0x323336;
const diffuser = 0xfff3dd;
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

// Crossing the same bronze joint has the same meaning in each room.
const doorTread = { edge: 22.42, width: 4.48, stone: 0x83796b };
export const northTread = { edge: -15.1, width: 4.2, stone: 0xb8ac95 };
const mirrorTread = { edge: 8.5, width: 7.1, stone: 0xb8ac95 };
const treadDepth = 2.2;

export function contacts(x: number, z: number) {
  const on = ({ edge, width }: typeof doorTread) =>
    Math.abs(x) <= width / 2 && z <= edge && z >= edge - treadDepth;
  return { atDoor: on(doorTread), inside: z <= 18.7, atBaths: on(mirrorTread) };
}

export function build(mat: T.Material) {
  const hall = new T.Scene();
  box(0, 15.1, 0, 30, 0.2, 38, basalt, 5);
  // A low service passage, sunk through the thick south wall.
  box(0, 9.3, 19.5, 30, 11.4, 1);
  box(0, 3.8, 29, 5.6, 0.4, 20, basalt, 7);
  box(0, 1.8, 39, 5.6, 3.6, 0.35, basalt);
  for (const s of [-1, 1]) {
    box(s * 8.46, 1.8, 19.5, 13.08, 3.6, 1);
    box(s * 2.7, 1.8, 29, 0.4, 3.6, 20);
    box(s * 2.37, 0.19, 29, 0.26, 0.38, 20, basalt);
    for (const z of [20, 27, 34, 38]) {
      box(s * 2.39, 1.8, z, 0.22, 3.6, 0.41, basalt);
      box(s * 2.27, 1.8, z, 0.04, 3.6, 0.19, iron, 1);
    }
    // Long edges of the shallow evaporation channels.
    for (const end of [-1, 1]) {
      const x = (end < 0 ? 2.96 : 4.75) * s,
        z = end * 8.5;
      for (const q of [-1, 1]) {
        box(x + q * 1.14, 0.074, z, 0.12, 0.15, 12.32, basalt);
        box(x + q * 1.14, 0.15, z, 0.048, 0.009, 12.32, bronze, 1);
        box(x, 0.074, z + q * 6.1, 2.2, 0.15, 0.12, basalt);
      }
      obstacles.push([x, z, 1.2, 6.16]);
    }
    if (s < 0) box(15.1 * s, 7.5, 0, 0.2, 15, 38);
    else {
      box(15.1, 9.5, 0, 0.2, 11, 38);
      box(15.1, 2, -16.1, 0.2, 4, 5.8);
      box(15.1, 2, 5.1, 0.2, 4, 27.8);
      for (const end of [-1, 1]) box(14.98, 2, -11 + end * 2.235, 0.06, 4, 0.07, bronze, 1);
    }
    for (const z of [-16, 8, 13, 17]) {
      if (s < 0 && z === -16) continue;
      const x = 10.7 * s;
      obstacles.push([x, z, 1.05, 1.12]);
      box(x, 7.5, z, 1.76, 15, 1.9);
      for (const f of [-1, 1]) {
        box(x, 7.5, z + f * 0.97, 1.32, 15, 0.09, basalt);
        for (let i = -3; i <= 3; i++) box(x + i * 0.18, 7.5, z + f * 1.04, 0.105, 15, 0.15);
        box(x + f * 0.9, 7.5, z, 0.1, 15, 0.32, iron, 1);
      }
      for (const y of [0.23, 13.8, 14.62]) {
        box(x, y, z, 2.1, 0.45, 2.24, basalt);
        box(x, y + 0.21, z, 2.12, 0.025, 2.26, bronze, 1);
      }
      if (s === 1 && z < 0) {
        box(0, 14.54, z, 30, 0.9, 1, basalt);
        box(0, 14.06, z, 30, 0.08, 0.32, iron, 1);
      }
      box(13.9 * s, 7.5, z, 2.2, 15, 1);
      obstacles.push([13.9 * s, z, 1.1, 0.5]);
    }
    // Cool air returns through louvres above the gallery.
    box(s * 14.96, 14.32, 0, 0.12, 0.76, 38, 0x141619);
    for (let i = 0; i < 5; i++) box(s * 14.85, 14.03 + 0.14 * i, 0, 0.15, 0.042, 38, iron, 1, s * 0.42);
    // A maintenance gallery runs around the outer walls.
    box(s * 13.85, 5.9, 0, 2.3, 0.24, 38, basalt);
    for (let i = -18; i <= 18; i += 2) box(s * 12.76, 6.53, i, 0.055, 1.05, 0.055, iron, 1);
    for (const y of [6.45, 7.04]) box(s * 12.76, y, 0, 0.055, 0.05, 38, bronze, 1);
    for (let i = -18; i <= 18; i += 3) {
      box(s * 14.77, 10.5, i, 0.45, 9, 0.33, basalt);
    }
  }
  // The illuminated west face is solid, vertically fluted limestone.
  // Its interrupted footprint is intentionally unlike the eastern sky opening.
  box(-7.74, 7.5, -7.5, 1.14, 15, 7.5, 0x89796a);
  obstacles.push([-7.6, -7.5, 0.87, 3.75]);
  for (let i = -8; i <= 8; i++) {
    const z = -7.5 + i * 0.42;
    const relief = 0.1 + 0.14 * (0.5 + 0.5 * Math.cos(i * 0.78));
    box(-7.17 + relief / 2, 7.5, z, relief, 15, 0.381, 0x9a8b7b);
  }
  for (const y of [0.29, 0.74, 1.04]) {
    const depth = 1.38 - 0.63 * y;
    box(-7.5 + depth / 2, y, -7.5, depth, 0.52, 7.69, 0x75695c);
    obstacles.push([-7.5 + depth / 2, -7.5, depth / 2, 3.845]);
  }
  for (const z of [-11.2, -3.8]) box(-7, 7.5, z, 0.44, 15, 0.11, bronze, 1);
  // The wall mirror is tucked behind the illuminated limestone.
  ring(-10.56, 3.8, -18.59, 3.42, 0.18, bronze);
  ring(-10.56, 3.8, -18.58, 3.39, 0.12, iron);
  add(new T.TorusGeometry(3.42, 0.035, 8, 192), -10.56, 3.8, -18.61, bronze, 1);
  // Continue the fluting across the two sliding leaves in the north wall.
  for (let i = -6; i <= 12; i++) {
    if (Math.abs(i) < 3) box(i * 1.1, 9.6, -18.75, 0.28, 10.8, 0.51, basalt);
    else box(i * 1.1, 7.5, -18.75, 0.28, 15, 0.51, basalt);
  }
  for (const s of [-1, 1]) {
    box(s * 2.35, 2.1, -18.74, 0.3, 4.2, 0.52, basalt);
    box(s * 2.23, 2.1, -18.47, 0.05, 4.2, 0.038, bronze, 1);
  }
  box(0, 4.09, -18.75, 4.6, 0.22, 0.52, basalt);
  // Shadow theatre. Three small sources share one patch of lime plaster.
  box(-14.96, 2.6, 0, 0.12, 5.2, 10.4, 0xe9e5d8);
  box(-8, 2.4, 0, 0.36, 4.8, 5.6, basalt);
  obstacles.push([-8, 0, 0.18, 2.8]);
  for (let i = -1; i <= 1; i++) {
    const z = i * 1.45;
    box(-8.19, 1.32, z, 0.035, 0.15, 0.15, [0xff2911, 0x24ff51, 0x295aff][i + 1]!, 2);
  }
  // A luminous diffuser behind two crossed sheets. Sheet intersections
  // are evaluated along view rays in the shader. Walk between their frames.
  box(13.3, 2.84, 0, 0.24, 5.6, 10.8, diffuser, 2);
  obstacles.push([13.3, 0, 0.12, 5.4]);
  for (const x of [13.01, 11.55]) {
    obstacles.push([x, 0, 0.055, 5.42]);
    for (const y of [0.08, 5.72]) box(x, y, 0, 0.3, 0.16, 10.85, iron, 1);
    for (let i = -3; i <= 3; i += 2) {
      box(x, 2.9, i * 1.8, 0.11, 5.8, 0.047, bronze, 1);
      box(x - 0.057, 2.9, i * 1.8, 0.01, 5.8, 0.02, iron, 1);
    }
  }
  for (const z of [-5.4, 5.4]) {
    box(13.23, 2.88, z, 0.47, 5.76, 0.11, basalt);
    obstacles.push([13.23, z, 0.24, 0.055]);
  }
  // Circular polymer panes held under diametral compression.
  for (const z of [-3.6, 0, 3.6]) {
    add(new T.TorusGeometry(1.63, 0.036, 10, 160).rotateY(Math.PI / 2), 12.78, 2.9, z, bronze, 1);
    for (const sign of [-1, 1]) {
      box(12.78, 2.9 + sign * 2.22, z, 0.22, 1.3, 0.24, iron, 1);
      box(12.78, 2.9 + sign * 1.56, z, 0.26, 0.12, 0.28, bronze, 1);
    }
    obstacles.push([12.78, z, 0.13, 1.69]);
  }
  // A silvered glass disc with fine brass joints, flush with the walking surface.
  // Ceiling coffers give the floor reflection a visible parallax cue.
  for (let i = -4; i <= 4; i++) box(i * 1.1, 14.84, 0, 0.14, 0.32, 37.9, concrete);
  for (const r of [3.04, 3.16]) {
    add(new T.TorusGeometry(r, 0.052, 10, 160).rotateX(-Math.PI / 2), 9.3, 14.946, -7.5, bronze, 1);
  }
  const architecture = batch(mat);
  hall.add(architecture);
  box(0, -0.11, 0, 30, 0.22, 38, 0x676863, 3);
  box(0, -0.11, 29, 5, 0.22, 20, 0x53585a, 3);
  // The first tread surrounds the sunlit patch. The second spans the
  // walkway between the baths. Both have the same brass nosing.
  for (const { edge, width, stone } of [doorTread, mirrorTread, northTread]) {
    const z = edge - treadDepth / 2;
    box(0, 0.003, z, width, 0.006, treadDepth, iron, 1);
    box(0, 0.008, z, width - 0.08, 0.008, 2.08, stone, 8);
    for (const side of [-1, 1]) {
      box(0, 0.01, z + side * 1.04, width - 0.04, 0.012, 0.084, bronze, 1);
      box(0, 0.01, z + side * 0.9, width - 0.04, 0.012, 0.024, bronze, 1);
      box(side * (width / 2 - 0.06), 0.01, z, 0.068, 0.012, 2.04, bronze, 1);
    }
  }
  const floor = batch(mat);
  box(0, 9.5, -19.1, 30, 11, 0.2);
  for (const s of [-1, 1]) box(s * 8.6, 2, -19.1, 12.8, 4, 0.2);
  add(new T.CircleGeometry(3.27, 192), -10.56, 3.8, -18.61, 0xffffff, 4);
  const wall = batch(mat);
  hall.add(floor, wall);
  const doors = [-1, 1].map((s) => {
    box(s * 0.969, 1.8, 19.49, 1.938, 3.6, 0.31, concrete);
    box(s * 0.038, 1.8, 19.659, 0.065, 3.6, 0.03, iron, 1);
    for (let i = 0; i < 5; i++) box(s * (1.46 + 0.085 * i), 1.8, 19.676, 0.043, 3.6, 0.064, basalt);
    const leaf = batch(mat);
    hall.add(leaf);
    return leaf;
  });
  const northDoors = [-1, 1].map((s) => {
    box(s * 1.1, 2, -19.33, 2.2, 4, 0.25, concrete);
    for (const x of [0.05, 1.1, 2.06]) box(s * x, 2, -19.13, x < 1 ? 0.095 : 0.21, 4, 0.14, basalt);
    box(s * 0.028, 2, -19.05, 0.05, 4, 0.04, bronze, 1);
    const leaf = batch(mat);
    hall.add(leaf);
    return leaf;
  });
  const eastDoors = [-1, 1].map((s) => {
    box(15.29, 2, s * 1.1, 0.25, 4, 2.2, concrete);
    box(15.18, 2, s * 0.045, 0.04, 4, 0.09, basalt);
    box(15.43, 2, s * 0.035, 0.05, 4, 0.07, bronze, 1);
    const leaf = batch(mat);
    leaf.position.z = -11;
    hall.add(leaf);
    return leaf;
  });
  return { hall, architecture, floor, wall, doors, northDoors, eastDoors };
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
    box(s * 0.105, -0.625, -0.026, 0.16, 0.11, 0.195, basalt, 6);
    add(new T.CylinderGeometry(0.072, 0.08, 0.105, 16), s * 0.105, -0.625, -0.12, basalt, 6);
    const leg = batch(mat);
    leg.position.y = 0.69;
    person.add(leg);
    return leg;
  });
  return { person, legs };
}
