import { poolMesh, poolWidth, poolLength } from './basin.ts';
import { sourceX, sourceY, screenX, screenY, separation } from './lanterns.ts';
import { loadStep, panelX, sheetSpacing } from './polariscope.ts';
import * as T from 'three';
import { optics, pivot } from './eclipse.ts';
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
export const sidePanels = [
  { x: -10.64, z: 0.86, halfWidth: 4.08, halfDepth: 4.38 },
  { x: 9.89, z: 0, halfWidth: 3.33, halfDepth: 5.52 },
];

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
  // The trunnions carry a reversible stone panel. The narrow dark slot
  // around it opens right through the wall, leaving its whole sweep clear.
  const half = optics.halfSize;
  const lower = pivot.y - half - 0.82,
    upper = pivot.y + half + 0.075;
  const width = 7.5;
  box(-7.74, lower * 0.5, pivot.z, 1.14, lower, width, 0x89796a);
  box(-7.74, (15 + upper) * 0.5, pivot.z, 1.14, 15 - upper, width, 0x89796a);
  obstacles.push([-7.6, -7.5, 0.87, 3.75]);
  for (let i = -8; i <= 8; i++) {
    const z = pivot.z + i * 0.42;
    const relief = 0.1 + 0.14 * (0.5 + 0.5 * Math.cos(i * 0.78));
    for (const [y, h] of [
      [lower * 0.5, lower],
      [(15 + upper) * 0.5, 15 - upper],
    ] as const)
      box(-7.17 + relief / 2, y, z, relief, h, 0.381, 0x9a8b7b);
  }
  for (const s of [-1, 1]) {
    const edge = half + 0.105,
      span = width / 2 - edge;
    box(-7.74, pivot.y, pivot.z + s * (edge + span / 2), 1.14, upper - lower, span, 0x89796a);
    box(-7.08, pivot.y, pivot.z + s * (edge + span / 2), 0.2, upper - lower, span, basalt);
    box(-7, pivot.y, pivot.z + s * (edge + 0.04), 0.19, upper - lower, 0.08, bronze, 1);
    const bearing = (r: number, h: number, z: number, c: number) => {
      add(
        new T.CylinderGeometry(r, r, h, 72).rotateX(Math.PI / 2),
        pivot.x,
        pivot.y,
        pivot.z + s * (half + z),
        c,
        1,
      );
    };
    bearing(0.145, 0.75, 0.31, iron);
    bearing(0.365, 0.36, 0.25, bronze);
    bearing(0.318, 0.39, 0.25, iron);
    bearing(0.254, 0.42, 0.25, bronze);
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
  const screenRadius = 3.18;
  const cut = Math.asin((screenY - 0.026) / screenRadius);
  const arc = Math.PI + 2 * cut;
  const plaster = new T.Shape();
  plaster.absarc(0, 0, screenRadius, -cut, Math.PI + cut, false);
  plaster.closePath();
  add(new T.ShapeGeometry(plaster, 96).rotateY(Math.PI / 2), screenX, screenY, 0, 0xe9e5d8, 8);
  for (const [r, t, c] of [
    [3.19, 0.041, iron],
    [3.23, 0.017, bronze],
    [3.28, 0.013, bronze],
  ] as const) {
    add(new T.TorusGeometry(r, t, 8, 192, arc).rotateZ(-cut).rotateY(Math.PI / 2), screenX, screenY, 0, c, 1);
  }
  for (let i = -1; i <= 1; i++) {
    const z = i * separation;
    const axis = new T.Vector3(screenX - sourceX, screenY - sourceY, -z).normalize();
    const origin = new T.Vector3(sourceX + 0.026, sourceY, z);
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
    const mount = (g: T.BufferGeometry, distance: number, colour: number, kind = 1) => {
      const at = origin.clone().addScaledVector(axis, distance);
      add(g.applyQuaternion(rotation), at.x, at.y, at.z, colour, kind);
    };
    obstacles.push([sourceX, z, 0.32, 0.295]);
    const stem = sourceX + 0.095;
    box(stem, 0.54, z, 0.204, 1.08, 0.32, basalt);
    for (const s of [-1, 1]) {
      box(stem, 0.59, z + 0.143 * s, 0.216, 1.04, 0.023, bronze, 1);
      box(stem, 1.253, z + 0.253 * s, 0.14, 0.33, 0.041, iron, 1);
      add(
        new T.CylinderGeometry(0.082, 0.082, 0.14, 24).rotateX(Math.PI / 2),
        stem,
        1.279,
        z + 0.24 * s,
        bronze,
        1,
      );
    }
    for (const y of [0.044, 0.18, 1.03]) {
      box(stem, y, z, 0.42, 0.056, 0.55, iron, 1);
      box(stem, y + 0.032, z, 0.37, 0.017, 0.52, bronze, 1);
    }
    box(stem, 0.11, z, 0.34, 0.15, 0.46, basalt);
    const barrel = (r1: number, r2: number, length: number, open = false) =>
      new T.CylinderGeometry(r1, r2, length, 48, 1, open).rotateX(Math.PI / 2);
    mount(barrel(0.201, 0.165, 0.33), -0.17, iron);
    mount(barrel(0.217, 0.193, 0.049), -0.041, bronze);
    mount(barrel(0.15, 0.16, 0.039), -0.351, bronze);
    for (let k = 0; k < 6; k++) mount(barrel(0.19, 0.19, 0.015), -0.32 + 0.036 * k, basalt);
    mount(barrel(0.285, 0.199, 0.32, true), 0.141, iron);
    mount(barrel(0.193, 0.279, 0.32, true).scale(1, 1, -1), 0.141, iron);
    mount(new T.TorusGeometry(0.282, 0.011, 8, 64), 0.301, bronze);
    mount(new T.TorusGeometry(0.131, 0.007, 8, 56), 0.002, bronze);
    // Flat square radiators behind thin field stops.
    add(
      new T.PlaneGeometry(0.15, 0.15).rotateY(-Math.PI / 2),
      sourceX,
      sourceY,
      z,
      [0xff2112, 0x15ff42, 0x2045ff][i + 1]!,
      2,
    );
  }
  // A luminous diffuser behind two crossed sheets. Sheet intersections
  // are evaluated along view rays in the shader. Walk between their frames.
  box(13.3, 2.84, 0, 0.24, 5.6, 10.8, diffuser, 2);
  obstacles.push([13.3, 0, 0.12, 5.4]);
  for (const x of [panelX + sheetSpacing, panelX]) {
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
    const angle = (loadStep * z) / 3.6;
    for (const [x, r, thickness, c] of [
      [12.78, 1.692, 0.051, iron],
      [12.721, 1.682, 0.021, bronze],
      [12.78, 1.633, 0.004, 0x899f9c],
    ] as const) {
      add(new T.TorusGeometry(r, thickness, 10, 160).rotateY(Math.PI / 2), x, 2.9, z, c, 1);
    }
    for (const sign of [-1, 1]) {
      // The press turns within a vertical yoke. Opposed shoes transmit
      // the load from the ring to the edge of the transparent disc.
      box(12.78, 2.9 + sign * 2.28, z, 0.18, 1.1, 0.18, iron, 1);
      box(12.78, 2.9 + sign * 1.78, z, 0.24, 0.14, 0.29, bronze, 1);
      box(12.78, 2.9 + sign * 2.25, z, 0.21, 0.76, 0.045, bronze, 1);
      for (const [at, w, h, d, c] of [
        [1.579, 0.168, 0.104, 0.18, iron],
        [1.635, 0.19, 0.042, 0.216, bronze],
        [1.52, 0.17, 0.025, 0.165, bronze],
      ] as const) {
        add(
          new T.BoxGeometry(w, h, d).rotateX(angle),
          12.78,
          2.9 + sign * at * Math.cos(angle),
          z + sign * at * Math.sin(angle),
          c,
          1,
        );
      }
      add(
        new T.CylinderGeometry(0.065, 0.065, 0.247, 12).rotateZ(Math.PI / 2),
        12.78,
        2.9 + sign * 1.78,
        z,
        iron,
        1,
      );
      add(
        new T.CylinderGeometry(0.042, 0.042, 0.257, 6).rotateZ(Math.PI / 2),
        12.78,
        2.9 + sign * 1.78,
        z,
        bronze,
        1,
      );
    }
    obstacles.push([12.78, z, 0.13, 1.69]);
  }
  // A silvered glass disc with fine brass joints, flush with the walking surface.
  // Ceiling coffers give the floor reflection a visible parallax cue.
  for (let i = -4; i <= 4; i++) box(i * 1.1, 14.84, 0, 0.14, 0.32, 37.9, concrete);
  for (const r of [3.04, 3.16]) {
    add(new T.TorusGeometry(r, 0.052, 10, 160).rotateX(-Math.PI / 2), 9.3, 14.946, -7.5, bronze, 1);
  }
  const architecture = new T.Group();
  architecture.add(batch(mat));
  // The fluted face and a fine ceramic projection ground share a
  // honeycomb carrier. Its rotation axis is parallel to the floor.
  const extent = 2 * half;
  box(-0.028, 0, 0, 0.148, extent, extent, iron, 1);
  for (let i = -6; i <= 6; i++) {
    const relief = 0.029 + 0.049 * (0.5 + 0.5 * Math.cos(i * 0.78));
    box(0.046 + relief / 2, 0, (i * extent) / 13, relief, extent, extent / 13 - 0.021, 0xb4a48f, 10);
  }
  box(-0.121, 0, 0, 0.038, extent - 0.14, extent - 0.14, 0xded1b6, 9);
  for (const side of [-1, 1]) {
    box(-0.075, 0, side * (half - 0.035), 0.14, extent, 0.07, bronze, 1);
    box(-0.075, side * (half - 0.035), 0, 0.14, 0.07, extent - 0.14, bronze, 1);
  }
  for (const r of [2.28, 2.38]) {
    add(new T.TorusGeometry(r, 0.012, 8, 192).rotateY(Math.PI / 2), -0.141, 0, 0, bronze, 1);
  }
  const screen = batch(mat);
  screen.position.copy(pivot);
  architecture.add(screen);
  hall.add(architecture);
  const pave = (x: number, z: number, w: number, d: number) => box(x, -0.11, z, w, 0.22, d, 0x676863, 3);
  pave(0, 0, 30, 4.8);
  for (const s of [-1, 1]) {
    const x = s < 0 ? 2.96 : 4.75;
    pave(0, s * 16.8, 30, 4.4);
    pave(0, 8.5 * s, 2 * (x - poolWidth / 2), 12.2);
    const edge = x + poolWidth / 2;
    for (const side of [-1, 1]) pave((side * (15 + edge)) / 2, s * 8.5, 15 - edge, 12.2);
  }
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
  for (const { x, z, halfWidth: w, halfDepth: d } of sidePanels) {
    for (const s of [-1, 1]) {
      box(x + s * w, 0.007, z, 0.066, 0.013, d * 2, bronze, 1);
      box(x, 0.007, z + s * d, 2 * w, 0.013, 0.066, bronze, 1);
      box(x + s * (w - 0.12), 0.007, z, 0.019, 0.013, d * 2 - 0.25, bronze, 1);
      box(x, 0.007, z + s * (d - 0.12), 2 * w - 0.25, 0.013, 0.019, bronze, 1);
    }
  }
  const floor = batch(mat);
  for (const s of [-1, 1])
    for (const side of [-1, 1]) {
      floor.add(poolMesh(mat, side * (s < 0 ? 2.96 : 4.75), s * 8.5, poolWidth, poolLength));
    }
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
  return { hall, architecture, screen, floor, wall, doors, northDoors, eastDoors };
}
