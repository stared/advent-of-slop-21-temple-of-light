import {
  sourceX,
  barrel as housing,
  sourceY,
  screenRadius,
  screenX,
  screenY,
  field,
  separation,
  stageX,
  stageZ,
} from './colourPlan.ts';
import { poolMesh } from './basin.ts';
import { axisZ, fold, bend, facePoint, foldNormal, stop } from './crossing.ts';
import * as T from 'three';
import { courtWall } from './courtPlan.ts';
import { Mason } from './vault.ts';
import { bridgeX, entryZ, exitZ, stairX, homePlate, chamfer, returnPools, thresholds } from './route.ts';
import { roof, eastWall } from './grating.ts';

const dark = 0x343338,
  stone = 0xb6a687,
  slate = 0x656567,
  bronze = 0xad743c;
const metal = 1;

// Two plates carry the view of the spectrum around the north turn.
// The third sightline leads from the detector vault back to the well.
export const angleMirrors = [
  [chamfer.x, entryZ - chamfer.z, -chamfer.dx, chamfer.dz, chamfer.length - 0.19],
  [homePlate.x, homePlate.z, homePlate.nx, homePlate.nz, homePlate.width],
  [-0.8, entryZ - 0.8, 1, 1, 3.8],
].map(([x, z, nx, nz, w]) => {
  const centre = new T.Vector3(x, 2, z);
  const normal = new T.Vector3(nx, 0, nz).normalize();
  const heading = Math.atan2(normal.x, normal.z);
  const width = w!;
  const height = 3.58;
  const corners = [-height / 2, height / 2].flatMap((y) =>
    [-width / 2, width / 2].map((x) =>
      new T.Vector3(x, y, 0).applyAxisAngle(new T.Vector3(0, 1, 0), heading).add(centre),
    ),
  );
  return { centre, heading, normal, width, height, corners, bounds: new T.Box3().setFromPoints(corners) };
});

function angles(gallery: Mason, home: Mason) {
  angleMirrors.forEach(({ centre, heading, width: w, height: h }, i) => {
    const m = i === 1 ? home : gallery;
    function place(g: T.BufferGeometry, x: number, y: number, d: number, c: number, kind = metal) {
      m.add(g.translate(x, y, d).rotateY(heading), centre.x, centre.y, centre.z, c, kind);
    }
    place(new T.PlaneGeometry(w, h), 0, 0, 0, 0xbeb9b1, 7 + i);
    place(new T.BoxGeometry(w + 0.19, h + 0.24, 0.16), 0, 0, -0.09, dark, 0);
    for (const side of [-1, 1]) {
      place(new T.BoxGeometry(0.058, h + 0.11, 0.084), (side * (w + 0.058)) / 2, 0, 0, bronze);
      place(new T.BoxGeometry(w + 0.05, 0.058, 0.084), 0, (side * (h + 0.058)) / 2, 0, bronze);
      place(new T.BoxGeometry(w + 0.24, 0.151, 0.22), 0, side * 1.927, 0, slate, 0);
      for (const row of [-1, 1]) {
        place(
          new T.BoxGeometry(0.106, 0.285, 0.054),
          (side * (w - 0.036)) / 2,
          row * (h / 2 - 0.186),
          0.039,
          bronze,
        );
        place(
          new T.CylinderGeometry(0.026, 0.026, 0.031, 8).rotateX(Math.PI / 2),
          (side * (w - 0.037)) / 2,
          row * (h / 2 - 0.185),
          0.077,
          dark,
        );
      }
    }
  });
}

function shadowTheatre(m: Mason) {
  const iron = 0x303338,
    basalt = 0x3e3a34;
  function add(g: T.BufferGeometry, x: number, y: number, z: number, c: number, kind = 0) {
    m.add(g.translate(x, y, z).rotateY(Math.PI / 2), stageX, 0, stageZ, c, kind);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, c: number, kind = 0) {
    add(new T.BoxGeometry(w, h, d), x, y, z, c, kind);
  }
  // Shadow theatre. Three small sources share one patch of lime plaster.
  add(new T.CircleGeometry(screenRadius, 144).rotateY(Math.PI / 2), screenX, screenY, 0, 0xf7f6ef, 13);
  add(new T.CylinderGeometry(1.48, 1.48, 0.21, 144).rotateZ(Math.PI / 2), screenX - 0.117, screenY, 0, iron);
  for (const [r, t, c] of [
    [1.38, 0.036, iron],
    [1.42, 0.016, bronze],
    [1.47, 0.011, bronze],
  ] as const) {
    add(new T.TorusGeometry(r, t, 8, 192).rotateY(Math.PI / 2), screenX, screenY, 0, c, 1);
  }
  for (let i = -1; i <= 1; i++) {
    const z = i * separation;
    const axis = new T.Vector3(screenX - sourceX, screenY - sourceY, -z).normalize();
    const origin = new T.Vector3(sourceX + housing.pivot, sourceY, z);
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
    const mount = (g: T.BufferGeometry, distance: number, colour: number, kind = 1) => {
      const at = origin.clone().addScaledVector(axis, distance);
      add(g.applyQuaternion(rotation), at.x, at.y, at.z, colour, kind);
    };

    const stem = sourceX + 0.095;
    box(stem, 0.54, z, 0.204, 1.08, 0.32, basalt);
    for (const s of [-1, 1]) {
      box(stem, 0.59, z + 0.143 * s, 0.216, 1.04, 0.023, bronze, 1);
      // Fixed cradle cheeks sit flush with the base. The dowels are
      // captive and recessed into the cheek instead of protruding handles.
      const offset = z + 0.229 * s;
      box(stem, 1.235, offset, 0.28, 0.296, 0.073, iron, 1);
      box(stem, 1.155, offset, 0.336, 0.095, 0.082, iron, 1);
      for (const side of [-1, 1]) {
        add(
          new T.CylinderGeometry(0.017, 0.017, 0.007, 12).rotateX(Math.PI / 2),
          stem + side * 0.096,
          1.235,
          offset + s * 0.036,
          basalt,
          1,
        );
      }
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
    mount(barrel(0.15, housing.collar, housing.thickness), -housing.back, bronze);
    for (let k = 0; k < 6; k++) mount(barrel(0.19, 0.19, 0.015), -0.32 + 0.036 * k, basalt);
    mount(barrel(0.285, 0.199, 0.32, true), 0.141, iron);
    mount(barrel(0.193, 0.279, 0.32, true).scale(1, 1, -1), 0.141, iron);
    mount(new T.TorusGeometry(0.282, 0.011, 8, 64), 0.301, bronze);
    mount(new T.TorusGeometry(0.131, 0.007, 8, 56), 0.002, bronze);
    // Flat square radiators behind thin field stops.
    add(
      new T.PlaneGeometry(field.pupil, field.pupil).rotateY(-Math.PI / 2),
      sourceX,
      sourceY,
      z,
      0xffffff,
      15 + i,
    );
  }
}

function hallEnds(m: Mason, f: Mason, home: Mason, pavingHome: Mason) {
  for (const north of [true, false]) {
    const portal = north ? entryZ : exitZ;
    const wall = north ? -73 : -16;
    const direction = north ? -1 : 1;
    const edge = 11;
    const neck = north ? -74.4 : -12;
    const length = north ? 2.8 : 8;
    f.slab(bridgeX, neck, 4.4, length);
    // Clip the lining against the vault walls and lintels.
    // Only the paving runs through the full depth of each opening.
    const start = north ? -75.8 : wall + 0.44;
    const end = north ? wall - 0.44 : courtWall.back;
    m.box(bridgeX, 4.15, (start + end) / 2, 4.4, 0.3, end - start, dark);
    m.box(29.68, 2, (start + end) / 2, 0.24, 4, end - start, dark);
    if (north) {
      f.slab(22.6, portal, 23.2, 4.4);
      m.box(22.6, 4.15, portal, 23.2, 0.3, 4.4, dark);
      m.box(22.6, 2, portal - 2.32, 23.2, 4, 0.24, slate);
      m.box(20.4, 2, portal + 2.32, 18.8, 4, 0.24, slate);
      m.box(34.32, 2, (-80.2 + end) / 2, 0.24, 4, end + 80.2, stone);
    } else {
      m.box(34.32, 2, (start + end) / 2, 0.24, 4, end - start, stone);
      pavingHome.slab(20.6, exitZ, 11.2, 4.4);
      pavingHome.slab(stairX, -8.4, 4.4, 0.8);
      home.box(20.7, 4.15, exitZ, 11, 0.3, 4.4, dark);
      home.box(stairX, 4.15, (end - 8.8) / 2, 4.4, 0.3, end + 8.8, dark);
      // The inner end belongs to the hall up to x=15.2. At the bend
      // the short reveal owns the corner, including the end of the run.
      home.box(20.7, 2, exitZ - 2.32, 11, 4, 0.24, slate);
      home.box(18.38, 2, exitZ + 2.32, 6.36, 4, 0.24, slate);
      home.box(26.32, 2, (end - 13.2) / 2, 0.24, 4, end + 13.2, stone);
      home.box(21.68, 2, (end - 8.8) / 2, 0.24, 4, end + 8.8, stone);
    }
    for (const s of [-1, 1]) {
      const x = bridgeX + s * 2.28;
      m.box(x - s * 0.012, 2, wall, 0.16, 4, 0.29, bronze, metal);
      m.box(x - s * 0.09, 0.13, neck, 0.13, 0.26, length, dark);
      m.box(x - s * 0.09, 0.27, neck, 0.12, 0.02, length, bronze, metal);
      for (let j = 0; north && j < 7; j++) {
        m.box(edge + 1.25 + j * 1.76, 2, portal + s * 2.18, 0.081, 4, 0.05, dark);
      }
    }
    // Deep door reveals. A broad slab over the throat takes the vault.
    m.box(22.9, 2, wall + direction * 0.22, 13.8, 4, 0.44, slate);
    m.box(45.1, 2, wall + direction * 0.22, 21.8, 4, 0.44, slate);
    m.box(36, 13, wall + direction * 0.22, 40, 18, 0.44, slate);
    for (let i = 0; i < 61; i++) {
      const x = 16.5 + (i * 39) / 60;
      const bottom = Math.abs(x - bridgeX) < 2.57 ? 4 : 0;
      m.box(x, (22 + bottom) / 2, wall - direction * 0.13, 0.26, 22 - bottom, 0.32, stone);
    }
    m.box(bridgeX, 4.2, wall - direction * 0.18, 5.08, 0.37, 0.43, dark);
  }
  home.tread(thresholds.return);
  m.tread(thresholds.counter);
}

function paving(m: Mason, f: Mason) {
  // The reflecting basins stop short of the light. The entire spectrum
  // falls onto one unbroken, walkable limestone surface.
  for (const [x, z, w, d] of returnPools) {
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
    f.slab(49.475, z, 13.05, 15.12);
    for (const d of [-1, 1]) f.slab(36, z + d * 9.03, 40, 2.94);
  }
  f.slab(36, roof.z, 40, 15, 0xbcb29f);
}

// A skew opening follows the reflected sunbeam through 3.5 m of stone.
function passage(m: Mason, f: Mason, material: T.Material) {
  const { east, west, aperture, ceiling, shutterX } = fold;
  const centre = axisZ(east);
  const a = centre - aperture,
    b = centre + aperture;
  m.box(15.85, 11, (-73 + a) / 2, 0.3, 22, 73 + a, slate);
  m.box(15.85, 11, (-16 + b) / 2, 0.3, 22, -16 - b, slate);
  m.box(15.85, (22 + ceiling) / 2, centre, 0.3, 22 - ceiling, aperture * 2, slate);
  function slope(g: T.BufferGeometry, x: number) {
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + axisZ(x + p.getX(i)));
    g.computeVertexNormals();
    return g;
  }
  const mid = (east + west) * 0.5,
    length = east - west;
  const slab = new T.PlaneGeometry(length, aperture * 2).rotateX(-Math.PI / 2);
  f.add(slope(slab, mid), mid, 0, 0, 0x57524d, 2);
  m.add(slope(new T.BoxGeometry(length, 0.22, aperture * 2), mid), mid, ceiling + 0.11, 0, dark);
  for (const s of [-1, 1]) {
    const edge = s * (aperture + 0.08);
    m.add(slope(new T.BoxGeometry(length, ceiling, 0.16), mid), mid, ceiling / 2, edge, stone);
    m.add(slope(new T.BoxGeometry(length, 0.16, 0.12), mid), mid, 0.08, edge - 0.084 * s, dark);
    m.box(east + 0.04, ceiling / 2, centre + edge, 0.12, ceiling, 0.16, dark);
    m.box(east + 0.11, ceiling / 2, centre + edge, 0.04, ceiling, 0.045, bronze, metal);
  }
  m.box(east + 0.09, ceiling + 0.13, centre, 0.18, 0.26, 2 * aperture + 0.32, stone);
  m.tread(stop);
  const gate = new Mason();
  gate.add(slope(new T.BoxGeometry(0.24, ceiling, aperture * 2), shutterX), shutterX, ceiling / 2, 0, slate);
  for (const y of [0.08, 0.17, ceiling - 0.08]) {
    gate.add(slope(new T.BoxGeometry(0.285, 0.058, aperture * 2), shutterX), shutterX, y, 0, bronze, metal);
  }
  return gate.mesh(material);
}

function heliostat(m: Mason) {
  const u = fold.halfWidth,
    v = fold.halfLength;
  const points = [facePoint(-u, -v), facePoint(u, -v), facePoint(u, v), facePoint(-u, v)];
  const face = new T.BufferGeometry().setFromPoints(points);
  face.setIndex([0, 2, 1, 0, 3, 2]);
  face.computeVertexNormals();
  m.add(face, 0, 0, 0, 0xeeeeeb, 5);
  // A low cantilever stays inside the mirror's own shadow and leaves
  // the full return bundle clear above the pedestrian opening.
  const cantilever = new T.Vector3(20.64, 2.24, bend.z - 0.22);
  m.tube(new T.Vector3(16, 2.24, cantilever.z), cantilever, 0.128, dark);
  m.box(16.08, 2.24, cantilever.z, 0.2, 1.08, 0.46, bronze, metal);
  for (const s of [-1, 1]) {
    const outer = facePoint(-u - 0.025, s * (v + 0.022));
    const inner = facePoint(u + 0.025, s * (v + 0.022));
    m.tube(outer, inner, 0.021, bronze);
    m.tube(facePoint(s * (u + 0.025), v + 0.022), facePoint(s * (u + 0.025), -v - 0.022), 0.019, dark);
    const anchor = facePoint(-0.48, 0.71 * s).addScaledVector(foldNormal, -0.101);
    const boss = facePoint(0.46, 0.71 * s).addScaledVector(foldNormal, -0.101);
    m.tube(anchor, boss, 0.078, dark);
    m.tube(anchor, facePoint(-0.48, 0.71 * s), 0.051, bronze);
    m.tube(boss, facePoint(0.46, 0.71 * s), 0.051, bronze);
    m.tube(anchor, cantilever, 0.044, dark);
    m.tube(boss, cantilever, 0.044, dark);
  }
}

export function cloister(mat: T.Material) {
  const m = new Mason(),
    f = new Mason();
  // The return arm and its turning mirror are visible from the first
  // hall. The court wall hides the entire grating vault from that arm.
  const home = new Mason(),
    pavingHome = new Mason();
  hallEnds(m, f, home, pavingHome);
  shadowTheatre(m);
  angles(m, home);
  paving(m, f);
  const shutter = passage(m, f, mat);
  heliostat(m);
  m.box(eastWall + 0.15, 11, roof.z, 0.3, 22, 57, 0xd4cbbc);
  for (const s of [-1, 1]) {
    // Stepped transverse arches die into the sides before the grating.
    for (let j = 0; j < 5; j++) {
      const z = roof.z + s * (9.64 + j * 4.44);
      for (const x of [16.18, eastWall - 0.18]) {
        const direction = x > 32 ? -1 : 1;
        m.box(x, 11, z, 0.41, 22, 0.86, slate);
        m.box(x + direction * 0.23, 11, z, 0.11, 22, 0.51, stone);
        m.box(x + direction * 0.286, 11, z, 0.036, 22, 0.095, bronze, metal);
      }
      const curve = new T.CylinderGeometry(17.72, 17.72, 0.76, 112, 1, true, Math.PI / 2, Math.PI).rotateX(
        Math.PI / 2,
      );
      m.add(curve.scale(19.72 / 17.72, 1, 1), 36, 4.28, z, stone);
      for (const d of [-1, 1]) {
        m.add(
          new T.TorusGeometry(17.72, 0.095, 12, 126, Math.PI).scale(19.72 / 17.72, 1, 1),
          36,
          4.28,
          z + d * 0.34,
          slate,
        );
        m.add(
          new T.TorusGeometry(17.627, 0.022, 10, 126, Math.PI).scale(19.72 / 17.72, 1, 1),
          36,
          4.28,
          z + d * 0.34,
          bronze,
          metal,
        );
      }
    }
    const lintel = new T.BoxGeometry(40, 0.32, 21.5);
    const top = lintel.attributes.position!;
    for (let i = 0; i < top.count; i++) {
      if (top.getZ(i) * s < 0) top.setZ(i, top.getZ(i) + s * 0.007 * (top.getY(i) + 0.16));
    }
    lintel.computeVertexNormals();
    m.add(lintel, 36, roof.y + 0.16, roof.z + s * 17.75, dark);
    const x = roof.x + (s * roof.width) / 2;
    const end = s > 0 ? eastWall : 16;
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
  const structure = home.mesh(mat),
    pavingReturn = pavingHome.mesh(mat);
  const ceiling = m.mesh(mat),
    floor = f.mesh(mat);
  structure.add(ceiling);
  pavingReturn.add(floor);
  for (const [x, z, w, d] of returnPools) floor.add(poolMesh(mat, x, z, w * 2, d * 2));
  function showGallery(visible: boolean) {
    ceiling.visible = floor.visible = shutter.visible = visible;
  }
  return { structure, floor: pavingReturn, galleryFloor: floor, shutter, showGallery };
}
