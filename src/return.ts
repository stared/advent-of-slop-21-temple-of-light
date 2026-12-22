import * as T from 'three';
import { Mason } from './vault.ts';
import { bridgeX, entryZ, exitZ, returnPools, thresholds } from './route.ts';
import { roof, eastWall } from './grating.ts';

const dark = 0x343338,
  stone = 0xb6a687,
  slate = 0x656567,
  bronze = 0xad743c;
const metal = 1;

function hallEnds(m: Mason, f: Mason) {
  for (const north of [true, false]) {
    const portal = north ? entryZ : exitZ;
    const wall = north ? -73 : -16;
    const direction = north ? -1 : 1;
    const edge = north ? 11 : 15;
    const width = 34.2 - edge;
    const midX = edge + width / 2;
    const neck = (wall + portal - direction * 2.2) / 2;
    const length = Math.abs(wall - portal) - 2.2;
    f.slab(midX, portal, width, 4.4);
    f.slab(bridgeX, neck, 4.4, length);
    m.box(midX, 4.15, portal, width, 0.3, 4.4, dark);
    m.box(midX, 2, portal + direction * 2.32, width, 4, 0.24, slate);
    m.box((edge + 29.8) / 2, 2, portal - direction * 2.32, 29.8 - edge, 4, 0.24, slate);
    m.box(34.32, 2, portal - direction * (length / 2), 0.24, 4, 4.4 + length, stone);
    m.box(bridgeX, 4.15, neck, 4.4, 0.3, length, dark);
    m.box(29.68, 2, neck, 0.24, 4, length, dark);
    for (const s of [-1, 1]) {
      const x = bridgeX + s * 2.28;
      m.box(x, 2, wall, 0.16, 4, 0.29, bronze, metal);
      m.box(x - s * 0.09, 0.13, neck, 0.13, 0.26, length, dark);
      m.box(x - s * 0.09, 0.27, neck, 0.12, 0.02, length, bronze, metal);
      for (let j = 0; j < 7; j++) {
        m.box(edge + 1.25 + j * 1.76, 2, portal + s * 2.18, 0.081, 4, 0.05, dark);
      }
    }
    // Deep door reveals. A broad slab over the throat takes the vault.
    m.box(22.9, 2, wall + direction * 0.22, 13.8, 4, 0.44, slate);
    m.box(43.1, 2, wall + direction * 0.22, 17.8, 4, 0.44, slate);
    m.box(34, 13, wall + direction * 0.22, 36, 18, 0.44, slate);
    for (let i = 0; i < 55; i++) {
      const x = 16.5 + (i * 35) / 54;
      const bottom = Math.abs(x - bridgeX) < 2.57 ? 4 : 0;
      m.box(x, (22 + bottom) / 2, wall - direction * 0.13, 0.26, 22 - bottom, 0.32, stone);
    }
    m.box(bridgeX, 4.2, wall - direction * 0.18, 5.08, 0.37, 0.43, dark);
  }
  m.tread(thresholds.return);
}

function paving(m: Mason, f: Mason) {
  // The reflecting basins stop short of the light. The entire spectrum
  // falls onto one unbroken, walkable limestone surface.
  for (const [x, z, w, d] of returnPools) {
    f.slab(x, z, w * 2, d * 2, 0x293d41, 3);
    for (const s of [-1, 1]) {
      m.box(x + s * w, 0.094, z, 0.14, 0.188, 2 * d, slate);
      m.box(x, 0.094, z + s * d, 2 * w + 0.14, 0.188, 0.14, slate);
      m.box(x + s * w, 0.194, z, 0.05, 0.012, 2 * d, bronze, metal);
      m.box(x, 0.194, z + s * d, 2 * w + 0.08, 0.012, 0.05, bronze, metal);
    }
  }
  for (const z of [-62.5, -26.5]) {
    f.slab(32, z, 4.5, 15.12);
    f.slab(18.525, z, 5.05, 15.12);
    f.slab(47.475, z, 9.05, 15.12);
    for (const d of [-1, 1]) f.slab(34, z + d * 9.03, 36, 2.94);
  }
  f.slab(34, roof.z, 36, 15, 0xbcb29f);
}

export function cloister(mat: T.Material) {
  const m = new Mason(),
    f = new Mason();
  hallEnds(m, f);
  paving(m, f);
  m.box(15.85, 11, roof.z, 0.3, 22, 57, slate);
  m.box(eastWall + 0.15, 11, roof.z, 0.3, 22, 57, 0xd4cbbc);
  for (const s of [-1, 1]) {
    // Stepped transverse arches die into the sides before the grating.
    for (let j = 0; j < 5; j++) {
      const z = roof.z + s * (9.64 + j * 4.44);
      for (const x of [16.18, 51.82]) {
        const direction = x > 32 ? -1 : 1;
        m.box(x, 11, z, 0.41, 22, 0.86, slate);
        m.box(x + direction * 0.23, 11, z, 0.11, 22, 0.51, stone);
        m.box(x + direction * 0.286, 11, z, 0.036, 22, 0.095, bronze, metal);
      }
      const curve = new T.CylinderGeometry(17.72, 17.72, 0.76, 112, 1, true, Math.PI / 2, Math.PI).rotateX(
        Math.PI / 2,
      );
      m.add(curve, 34, 4.28, z, stone);
      for (const d of [-1, 1]) {
        m.add(new T.TorusGeometry(17.72, 0.095, 12, 126, Math.PI), 34, 4.28, z + d * 0.34, slate);
        m.add(new T.TorusGeometry(17.627, 0.022, 10, 126, Math.PI), 34, 4.28, z + d * 0.34, bronze, metal);
      }
    }
    const lintel = new T.BoxGeometry(36, 0.32, 21.5);
    const top = lintel.attributes.position!;
    for (let i = 0; i < top.count; i++) {
      if (top.getZ(i) * s < 0) top.setZ(i, top.getZ(i) + s * 0.007 * (top.getY(i) + 0.16));
    }
    lintel.computeVertexNormals();
    m.add(lintel, 34, roof.y + 0.16, roof.z + s * 17.75, dark);
    const x = roof.x + (s * roof.width) / 2;
    const end = s > 0 ? 52 : 16;
    // Splay both reveals toward the Sun. Recess the retaining strips
    // outside the aperture, clear of the steepest diffracted ray.
    const slope = 0.62 + s * 0.009;
    const block = new T.BoxGeometry(Math.abs(x - end), 0.32, roof.length);
    const points = block.attributes.position!;
    for (let i = 0; i < points.count; i++) {
      if (points.getX(i) * s < 0) points.setX(i, points.getX(i) + (points.getY(i) + 0.16) * slope);
    }
    block.computeVertexNormals();
    m.add(block, (x + end) / 2, roof.y + 0.16, roof.z, dark);
    m.box(x + s * 0.217, roof.y - 0.002, roof.z, 0.22, 0.004, roof.length, bronze, metal);
    m.box(32, roof.y - 0.002, roof.z + s * 7.15, 1.45, 0.004, 0.18, bronze, metal);
  }
  m.add(
    new T.PlaneGeometry(roof.width, roof.length).rotateX(Math.PI / 2),
    roof.x,
    roof.y,
    roof.z,
    0xffffff,
    4,
  );
  return { structure: m.mesh(mat), floor: f.mesh(mat) };
}
