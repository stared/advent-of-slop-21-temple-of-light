import { hallMouth, obscura, fieldStop } from './westPlan.ts';
import { valve, drawStone } from './cistern.ts';
import { closedEdge, well } from './oculus.ts';
import { tilt } from './sun.ts';
import { poolMesh } from './basin.ts';
import {
  groundGlass,
  frontBathX,
  frontWidth,
  bathX,
  coping,
  poolWidth,
  poolLength,
  paddle,
  westBank,
  southPaddle,
  southBank,
} from './wake.ts';
import { loadStep, panelX, sheetSpacing, frontExtent, backExtent } from './polariscope.ts';
import * as T from 'three';
import { collector, optics, pivot } from './eclipse.ts';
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
  if (horizontal) g.rotateX(Math.PI / 2);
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
const treadDepth = 2.2;
export const panelTread = { x: 9.89, z: 0, halfWidth: 3.33, halfDepth: frontExtent + 0.12 };

export function contacts(x: number, z: number) {
  const on = ({ edge, width }: typeof doorTread) =>
    Math.abs(x) <= width / 2 && z <= edge && z >= edge - treadDepth;
  return { atDoor: on(doorTread), inside: z <= 18.7 };
}

export function build(mat: T.Material) {
  const hall = new T.Scene();
  // The actual opening is cut through the soffit. The well leans into the
  // Sun. Its slight flare clears the entire disc even at the outer rim.
  const ceiling = new T.Shape();
  ceiling.moveTo(-15, -19).lineTo(-15, 19).lineTo(15, 19).lineTo(15, -19).closePath();
  const hole = new T.Path();
  hole.absarc(well.x, well.z, well.radius, 0, 2 * Math.PI, false);
  ceiling.holes.push(hole);
  add(new T.ShapeGeometry(ceiling, 128).rotateX(Math.PI / 2), 0, well.y, 0, basalt, 5);
  const lip = well.radius + well.flare;
  const lining = new T.CylinderGeometry(lip, well.radius, well.rise, 256, 1, true);
  // Reverse the winding for the inside of the reveal, then shear the cylinder.
  const index = lining.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const first = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, first);
  }
  lining.applyMatrix4(new T.Matrix4().makeShear(0, 0, tilt, 0, 0, 0));
  lining.computeVertexNormals();
  add(lining, well.x + (tilt * well.rise) / 2, well.y + well.rise / 2, well.z, concrete, 13);
  add(
    new T.CircleGeometry(lip + 0.001, 256).rotateX(Math.PI / 2),
    well.x + tilt * well.rise,
    well.y + well.rise,
    well.z,
    0xffffff,
    14,
  );
  ring(well.x, well.y - 0.004, well.z, well.radius + 0.096, 0.09, bronze, 1, true);
  // A low service passage, sunk through the thick south wall.
  box(0, 9.3, 19.5, 30, 11.4, 1);
  box(0, 3.8, 29.5, 5.6, 0.4, 19, basalt, 7);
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
      const x = (end < 0 ? bathX : frontBathX) * s,
        z = end * 8.5,
        width = end < 0 ? poolWidth : frontWidth;
      for (const q of [-1, 1]) {
        const rim = x + (q * (width + coping.width)) / 2;
        box(rim, coping.top - 0.075, z, coping.width, 0.15, 12.32, basalt);
        box(rim, 0.15, z, 0.021, 0.009, 12.32, 0x705238, 1);
        box(x, 0.074, z + q * 6.1, width + 0.04, 0.15, 0.12, basalt);
      }
      obstacles.push([x, z, width / 2 + coping.width, 6.16]);
    }
    if (s < 0) {
      const { z, half, height } = hallMouth;
      box(-15.1, (15 + height) / 2, 0, 0.2, 15 - height, 38);
      for (const [a, b] of [
        [-19, z - half],
        [z + half, 19],
      ] as const)
        box(-15.1, height / 2, (a + b) / 2, 0.2, height, b - a);
    } else {
      box(15.1, 9.5, 0, 0.2, 11, 38);
      box(15.1, 2, -16.1, 0.2, 4, 5.8);
      box(15.1, 2, 5.1, 0.2, 4, 27.8);
      for (const end of [-1, 1]) box(14.98, 2, -11 + end * 2.225, 0.06, 4, 0.07, bronze, 1);
    }
    for (const z of [-16, 9, 13, 17]) {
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
  // Splay the deep lower reveal so the reverse of the ground glass
  // can be seen from the aisle and from the far edge of the bath.
  const { base, top, halfWidth, x: plane } = groundGlass;
  const rear = -8.31,
    rim = -7.17,
    height = top - base,
    level = (base + top) / 2;
  const sill = new T.BoxGeometry(rim - rear, base, width);
  const corners = sill.attributes.position!;
  for (let i = 0; i < corners.count; i++) {
    if (corners.getX(i) < 0 && corners.getY(i) > 0) corners.setY(i, base / 2 - 2.73);
  }
  sill.computeVertexNormals();
  add(sill, (rim + rear) * 0.5, base / 2, pivot.z, 0x89796a);
  box(-7.74, (lower + top) * 0.5, pivot.z, 1.14, lower - top, width, 0x89796a);
  for (const sign of [-1, 1]) {
    const edge = halfWidth + 0.025;
    box(-7.74, level, pivot.z + sign * (width / 2 + edge) * 0.5, 1.14, height, width / 2 - edge, 0x89796a);
    box(plane - 0.14, level, pivot.z + sign * halfWidth, 0.31, height, 0.05, bronze, 1);
    box(plane - 0.14, level + sign * height * 0.5, pivot.z, 0.31, 0.05, 2 * halfWidth + 0.04, bronze, 1);
  }
  box(plane - 0.006, level, pivot.z, 0.012, height, 2 * halfWidth, 0xf6f1e6, 18);
  box(-7.74, (15 + upper) * 0.5, pivot.z, 1.14, 15 - upper, width, 0x89796a);
  obstacles.push([-7.6, -7.5, 0.87, 3.75]);
  for (let i = -8; i <= 8; i++) {
    const z = pivot.z + i * 0.42;
    const relief = 0.1 + 0.14 * (0.5 + 0.5 * Math.cos(i * 0.78));
    for (const [y, h] of [
      [base * 0.5, base],
      [(15 + upper) * 0.5, 15 - upper],
    ] as const)
      box(-7.17 + relief / 2, y, z, relief, h, 0.381, 0x9a8b7b);
  }
  for (const s of [-1, 1]) {
    const edge = half + 0.105,
      span = width / 2 - edge;
    // Hang the two journals from the crosshead. A pier extending to
    // the sill here would mask the crescent from the western pupil.
    const bottom = pivot.y - 0.46;
    const centre = (upper + bottom) * 0.5;
    const h = upper - bottom;
    box(-7.74, centre, pivot.z + s * (edge + span / 2), 1.14, h, span, 0x89796a);
    box(-7.08, centre, pivot.z + s * (edge + span / 2), 0.2, h, span, basalt);
    box(-7, centre, pivot.z + s * (edge + 0.04), 0.19, h, 0.08, bronze, 1);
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
  for (const z of [-11.2, -3.8]) box(-7, lower / 2, z, 0.44, lower, 0.11, bronze, 1);
  // The wall mirror is tucked behind the illuminated limestone.
  ring(-10.56, 3.8, -18.59, 3.42, 0.18, bronze);
  ring(-10.56, 3.8, -18.58, 3.39, 0.12, iron);
  add(new T.TorusGeometry(3.42, 0.035, 8, 192), -10.56, 3.8, -18.61, bronze, 1);
  // Continue the fluting across the two sliding leaves in the north wall.
  for (let i = -6; i <= 12; i++) {
    if (Math.abs(i) < 3) box(i * 1.1, 9.6, -18.75, 0.28, 10.8, 0.51, basalt);
    else if (i >= -6 && i <= -3) {
      // Splay the flutes clear of the entire entrance pupil.
      for (const [lo, hi] of [
        [0, obscura.aperture.y - 0.93],
        [obscura.aperture.y + 0.93, 15],
      ] as const)
        box(i * 1.1, (lo + hi) / 2, -18.75, 0.28, hi - lo, 0.51, basalt);
    } else box(i * 1.1, 7.5, -18.75, 0.28, 15, 0.51, basalt);
  }
  for (const s of [-1, 1]) {
    box(s * 2.35, 2.1, -18.74, 0.3, 4.2, 0.52, basalt);
    box(s * 2.23, 2.1, -18.47, 0.05, 4.2, 0.038, bronze, 1);
  }
  box(0, 4.09, -18.75, 4.6, 0.22, 0.52, basalt);
  // A luminous diffuser behind two crossed sheets. Sheet intersections
  // are evaluated along view rays in the shader. Walk between their frames.
  // Only the front emits. The backing is opaque on the return walk.
  box(13.306, 2.9, 0, 0.228, 5.64, 10.8, basalt);
  add(new T.PlaneGeometry(10.72, 5.56).rotateY(-Math.PI / 2), 13.18, 2.9, 0, diffuser, 2);
  for (const z of [-5.36, 5.36]) {
    box(13.3, 2.9, z, 0.24, 5.64, 0.06, iron, 1);
    // Keep the edge readable from inside the narrow inspection aisle.
    box(panelX, 2.9, Math.sign(z) * (frontExtent - 0.04), 0.09, 5.58, 0.04, iron, 1);
    box(panelX + 0.048, 2.9, Math.sign(z) * (frontExtent - 0.04), 0.008, 5.58, 0.034, bronze, 1);
  }
  obstacles.push([13.3, 0, 0.12, backExtent]);
  for (const x of [panelX + sheetSpacing, panelX]) {
    const extent = x === panelX ? frontExtent : backExtent;
    obstacles.push([x, 0, 0.055, extent + 0.02]);
    for (const y of [0.08, 5.72]) box(x, y, 0, 0.3, 0.16, 2 * extent + 0.05, iron, 1);
    for (const z of [-extent, -1.8, 1.8, extent]) {
      box(x, 2.9, z, 0.11, 5.8, 0.047, bronze, 1);
      box(x - 0.057, 2.9, z, 0.01, 5.8, 0.02, iron, 1);
    }
  }
  // Deep returns shield the bare diffuser from the far bank. Leave
  // enough room to walk between the two frames and inspect the source.
  for (const sign of [-1, 1]) {
    const z = sign * backExtent;
    box(12.99, 2.88, z, 0.94, 5.76, 0.14, basalt);
    obstacles.push([12.99, z, 0.47, 0.07]);
    const end = sign * (frontExtent - 0.035);
    box(panelX + 0.092, 2.9, end, 0.094, 5.8, 0.07, iron, 1);
    obstacles.push([panelX + 0.092, end, 0.047, 0.035]);
  }
  // Two compressed panes and a uniform wave plate. All three are held in yokes.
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
      if (z > 0) continue;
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
  // Ceiling coffers give the floor reflection a visible parallax cue.
  for (let i = -4; i <= 4; i++) box(i * 1.1, 14.84, 0, 0.14, 0.32, 37.9, concrete);
  // The aperture has no moving rim. The leaf runs in two channels, with
  // a screw and a captive nut outside each guide. Local z=0 is the cutting edge.
  const length = -2 * closedEdge;
  const guideZ = well.z + length / 2;
  const leafY = well.y - well.lip - well.thickness / 2;
  const shaftY = 14.66;
  const screwX = 3.28;
  for (const side of [-1, 1]) {
    const railX = well.x + side * 3.095;
    box(railX, 14.86, guideZ, 0.12, 0.28, 12.22, iron, 1);
    box(railX - side * 0.05, 14.81, guideZ, 0.216, 0.04, 12.22, bronze, 1);
    for (const end of [-1, 1]) {
      box(railX - side * 0.045, 14.885, guideZ + end * 6.05, 0.24, 0.23, 0.12, iron, 1);
      const x = well.x + screwX * side,
        z = guideZ + end * 3.5;
      box(x, 14.76, z, 0.31, 0.48, 0.22, iron, 1);
      add(new T.CylinderGeometry(0.126, 0.126, 0.29, 32).rotateX(Math.PI / 2), x, shaftY, z, bronze, 1);
      if (end === 1) {
        box(x, 14.72, z + 0.5, 0.45, 0.56, 0.78, basalt);
        for (const dz of [0.19, 0.79]) box(x, 14.72, z + dz, 0.47, 0.56, 0.037, iron, 1);
      }
    }
  }
  const architecture = new T.Group();
  architecture.add(batch(mat));
  const { setStop, plate, diaphragm } = secondary(mat, architecture);
  const screws = [-1, 1].map((side) => {
    add(new T.CylinderGeometry(0.064, 0.064, 7, 32).rotateX(Math.PI / 2), 0, 0, 0, 0x88847b, 17);
    const screw = batch(mat);
    screw.position.set(well.x + screwX * side, shaftY, guideZ);
    architecture.add(screw);
    return screw;
  });
  // Pale anodized aluminium between the ribs catches the diffuse
  // return from the stone while the shutter is still in silhouette.
  box(0, 0, (length + 0.055) / 2, 6, well.thickness, length - 0.055, 0xdaddda, 16);
  box(0, 0, 0.0275, 6, well.thickness, 0.055, bronze, 1);
  // Shallow transverse stringers stiffen the long face. All sit behind
  // the shoe and neither bearing projects over the beam.
  for (let i = 0; i <= 4; i++) {
    const z = 0.16 + ((length - 0.32) * i) / 4;
    box(0, -0.109, z, 5.79, 0.092, 0.074, iron, 1);
    box(0, -0.163, z, 5.79, 0.016, 0.135, 0x5c554e, 1);
  }
  for (const side of [-1, 1]) {
    box(side * 2.89, -0.117, length / 2, 0.076, 0.108, length, iron, 1);
    for (const z of [0.38, length - 0.38]) box(side * 2.975, -0.071, z, 0.065, 0.016, 0.47, bronze, 1);
    // Drop arms clear the underside of the guides.
    box(side * 2.89, -0.21, length / 2, 0.112, 0.14, 0.22, bronze, 1);
    box(side * 3.06, shaftY - leafY, length / 2, 0.36, 0.091, 0.22, bronze, 1);
    add(
      new T.CylinderGeometry(0.115, 0.115, 0.36, 32).rotateX(Math.PI / 2),
      side * screwX,
      shaftY - leafY,
      length / 2,
      bronze,
      1,
    );
  }
  const slide = batch(mat);
  function setSlide(edge: number) {
    slide.position.set(well.x, leafY, well.z + edge);
    for (const screw of screws) screw.rotation.z = (-(edge - closedEdge) * 2 * Math.PI) / well.lead;
  }
  setSlide(closedEdge);
  architecture.add(slide);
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
  screen.rotation.z = collector;
  architecture.add(screen);
  hall.add(architecture);
  const pave = (x: number, z: number, w: number, d: number) => box(x, -0.11, z, w, 0.22, d, 0x676863, 3);
  pave(0, 0, 30, 4.8);
  for (const s of [-1, 1]) {
    const x = s < 0 ? bathX : frontBathX,
      width = s < 0 ? poolWidth : frontWidth;
    pave(0, s * 16.8, 30, 4.4);
    pave(0, 8.5 * s, 2 * (x - width / 2), 12.2);
    const edge = x + width / 2;
    for (const side of [-1, 1]) pave((side * (15 + edge)) / 2, s * 8.5, 15 - edge, 12.2);
  }
  box(0, -0.11, 29, 5, 0.22, 20, 0x53585a, 3);
  // Both door releases have a brass-edged tread.
  for (const { edge, width, stone } of [doorTread, northTread]) {
    const z = edge - treadDepth / 2;
    box(0, 0.003, z, width, 0.006, treadDepth, iron, 1);
    box(0, 0.008, z, width - 0.08, 0.008, 2.08, stone, 8);
    for (const side of [-1, 1]) {
      box(0, 0.01, z + side * 1.04, width - 0.04, 0.012, 0.084, bronze, 1);
      box(0, 0.01, z + side * 0.9, width - 0.04, 0.012, 0.024, bronze, 1);
      box(side * (width / 2 - 0.06), 0.01, z, 0.068, 0.012, 2.04, bronze, 1);
    }
  }
  {
    const { x, z, halfWidth: w, halfDepth: d } = panelTread;
    for (const s of [-1, 1]) {
      box(x + s * w, 0.007, z, 0.066, 0.013, d * 2, bronze, 1);
      box(x, 0.007, z + s * d, 2 * w, 0.013, 0.066, bronze, 1);
      box(x + s * (w - 0.12), 0.007, z, 0.019, 0.013, d * 2 - 0.25, bronze, 1);
      box(x, 0.007, z + s * (d - 0.12), 2 * w - 0.25, 0.013, 0.019, bronze, 1);
    }
  }
  const floor = batch(mat);
  // A single movable stone across the walk. Its two bronze push rods
  // end at the continuous line of feed slots on either side.
  box(0, 0.015, valve.z, valve.width, 0.03, valve.length, iron, 1);
  box(0, 0.031, valve.z, valve.width - 0.06, 0.005, valve.length - 0.06, 0x998e78, 8);
  for (const s of [-1, 1]) {
    box(0, 0.034, valve.z + s * 0.49, valve.width, 0.006, 0.034, bronze, 1);
    box(s * 1.67, 0.035, valve.z, 0.045, 0.009, 1.02, bronze, 1);
  }
  const keyStone = batch(mat);
  architecture.add(keyStone);
  {
    const { x, z, width: w, length: d } = drawStone;
    box(x, 0.013, z, w, 0.026, d, iron, 1);
    box(x, 0.026, z, w - 0.058, 0.006, d - 0.058, 0xb7af9c, 8);
    for (const s of [-1, 1]) {
      box(x, 0.029, z + s * (d / 2 - 0.063), w - 0.06, 0.005, 0.038, bronze, 1);
      box(x + s * (w / 2 - 0.06), 0.029, z, 0.043, 0.005, d - 0.056, bronze, 1);
    }
  }
  const returnValve = batch(mat);
  architecture.add(returnValve);
  // One short section of the outer bank bridges the coping. A tread
  // and a narrow, partly immersed shoe travel vertically together.
  function footplate(paddle: typeof southPaddle, westBank: number) {
    box(paddle.x, 0.014, paddle.z, paddle.tread, 0.028, paddle.length, iron, 1);
    box(paddle.x, 0.029, paddle.z, paddle.tread - 0.052, 0.006, paddle.length - 0.052, 0x998e78, 8);
    box(westBank + paddle.width / 2, 0.092, paddle.z, paddle.width, 0.234, paddle.length, bronze, 1);
    for (const z of [paddle.z - 0.54, paddle.z + 0.54]) {
      box(westBank - 0.246, 0.119, z, 0.063, 0.186, 0.056, iron, 1);
      box(westBank - 0.107, 0.205, z, 0.337, 0.034, 0.056, iron, 1);
    }
    const plunger = batch(mat);
    architecture.add(plunger);
    return plunger;
  }
  const plunger = footplate(paddle, westBank);
  const southPlunger = footplate(southPaddle, southBank);
  for (const s of [-1, 1])
    for (const side of [-1, 1]) {
      floor.add(
        poolMesh(
          mat,
          side * (s < 0 ? bathX : frontBathX),
          s * 8.5,
          s < 0 ? poolWidth : frontWidth,
          poolLength,
        ),
      );
    }
  const limestone = 0xcac6b9;
  const { aperture, clearance: r } = obscura;
  const left = aperture.x - r,
    right = aperture.x + r;
  // Face of the removable aperture cartridge. The retaining ring
  // surrounds the off-axis stop without cutting into its clear area.
  const inset = new T.Shape();
  inset.moveTo(-r, -r).lineTo(r, -r).lineTo(r, r).lineTo(-r, r).closePath();
  inset.holes.push(fieldStop(1));
  const front = aperture.z + obscura.stop.distance;
  add(new T.ShapeGeometry(inset), aperture.x, aperture.y, front, limestone);
  ring(aperture.x, aperture.y, front + 0.001, 0.332, 0.05, bronze);
  ring(aperture.x, aperture.y, front + 0.002, 0.282, 0.01, iron);
  for (const [l, h] of [
    [-15, left],
    [right, 15],
  ] as const)
    box((l + h) / 2, 9.5, -19.1, h - l, 11, 0.2, limestone);
  for (const [lo, hi] of [
    [4, aperture.y - r],
    [aperture.y + r, 15],
  ] as const)
    box(aperture.x, (lo + hi) / 2, -19.1, 2 * r, hi - lo, 0.2, limestone);
  for (const s of [-1, 1]) box(s * 8.6, 2, -19.1, 12.8, 4, 0.2, limestone);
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
    box(s * 1.1, 2, -19.33, 2.2, 4, 0.25, basalt);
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
  return {
    hall,
    architecture,
    screen,
    slide,
    setSlide,
    setStop,
    diaphragm,
    plate,
    plunger,
    southPlunger,
    keyStone,
    returnValve,
    floor,
    wall,
    doors,
    northDoors,
    eastDoors,
  };
}

function secondary(mat: T.Material, architecture: T.Group) {
  // The secondary diaphragm has twelve straight edges. Construct its
  // open polygon explicitly, leaving actual empty space for the ray
  // toward the Sun. Keep the perforated plate behind it until it closes.
  const sides = optics.blades;
  const blades = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(2 * sides * 3), 3);
  const inward = new T.BufferAttribute(new Float32Array(2 * sides * 3), 3);
  const surface = new T.BufferAttribute(new Float32Array(2 * sides * 4), 4);
  const indices = [];
  const vertices: { dx: number; dz: number }[] = [];
  const extent = well.radius / Math.cos(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const phi = ((2 * i - 1) * Math.PI) / sides;
    const dx = Math.cos(phi) * extent,
      dz = Math.sin(phi) * extent;
    vertices.push({ dx, dz });
    const a = 2 * i,
      b = (a + 2) % (2 * sides);
    indices.push(a, a + 1, b + 1, a, b + 1, b);
    positions.setXYZ(a + 1, dx, 0, dz);
    for (const j of [a, a + 1]) {
      inward.setXYZ(j, 0, -1, 0);
      surface.setXYZW(j, 0.1, 0.1, 0.1, 15);
    }
  }
  blades.setAttribute('position', positions);
  blades.setAttribute('normal', inward);
  blades.setAttribute('finish', surface);
  blades.setIndex(indices);
  const diaphragm = new T.Mesh(blades, mat);
  diaphragm.position.set(well.x, well.y + 0.0001, well.z);
  add(new T.CircleGeometry(well.radius, 256).rotateX(Math.PI / 2), well.x, well.y + 0.0002, well.z, iron, 19);
  const plate = batch(mat);
  architecture.add(diaphragm, plate);
  let stop = -1;
  function setStop(close: number, holes: number) {
    const open = 1 - close + holes;
    if (open !== stop) {
      stop = open;
      for (const [i, { dx, dz }] of vertices.entries()) positions.setXYZ(2 * i, dx * open, 0, dz * open);
      positions.needsUpdate = true;
    }
    diaphragm.visible = open < 1;
    plate.visible = holes > 0;
    // Keep CPU sight-line queries and the rendered mesh in agreement.
    blades.setDrawRange(0, diaphragm.visible ? indices.length : 0);
    plate.geometry.setDrawRange(0, plate.visible ? plate.geometry.attributes.position!.count : 0);
  }
  setStop(0, 0);
  return { setStop, plate, diaphragm };
}
