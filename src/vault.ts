import { cell } from './impact.ts';
import { axisZ, fold, wetStop } from './crossing.ts';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pool, channel, thresholds, type Footprint } from './route.ts';
import { plumbing } from './guides.ts';
import { lens, sheet, head, absorber } from './scan.ts';

const concrete = 0x938776,
  limestone = 0xc6bda8,
  dark = 0x41444a,
  bronze = 0xbd864d,
  iron = 0x303338;
export const finish = {
  masonry: 0,
  metal: 1,
  paving: 2,
  water: 3,
  absorber: 4,
  glass: 5,
  white: 6,
  black: 7,
};
const { metal, paving, water, glass } = finish;

// One static batch per independently visible room, one for all water and
// paving. Finishes are linear reflectance with a fourth material index.
export class Mason {
  parts: T.BufferGeometry[] = [];
  add(g: T.BufferGeometry, x: number, y: number, z: number, color: number, kind = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    const c = new T.Color(color);
    const n = geo.attributes.position!.count;
    const attributes = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) attributes.set([c.r, c.g, c.b, kind], i * 4);
    geo.setAttribute('finish', new T.BufferAttribute(attributes, 4));
    geo.deleteAttribute('uv');
    this.parts.push(geo.translate(x, y, z));
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, c = concrete, kind = 0) {
    this.add(new T.BoxGeometry(w, h, d), x, y, z, c, kind);
  }
  tube(start: T.Vector3, end: T.Vector3, r: number, c = bronze, kind = metal, sides = 20) {
    const delta = end.clone().sub(start);
    const mid = start.clone().lerp(end, 0.5);
    const axis = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
    const tube = new T.CylinderGeometry(r, r, start.distanceTo(end), sides).applyQuaternion(axis);
    this.add(tube, mid.x, mid.y, mid.z, c, kind);
  }
  arch(y: number, z: number, r: number, d: number, c: number, kind = 0) {
    const vault = new T.CylinderGeometry(r, r, d, 128, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
    this.add(vault, 0, y, z, c, kind);
  }
  rib(y: number, z: number, r: number, w: number, c = bronze, kind = metal) {
    this.add(new T.TorusGeometry(r, w, 10, 144, Math.PI), 0, y, z, c, kind);
  }
  slab(x: number, z: number, w: number, d: number, c = 0x494848, kind = paving) {
    const moving = kind === water && x >= 0;
    this.add(
      new T.PlaneGeometry(w, d, moving ? Math.round(w / cell) : 1, moving ? Math.round(d / cell) : 1).rotateX(
        -Math.PI / 2,
      ),
      x,
      0,
      z,
      c,
      kind,
    );
  }
  tread([x, z, w, d]: Readonly<Footprint>, side = 1, across = w > d) {
    this.box(x * side, 0.003, z, w * 2, 0.006, d * 2, iron, metal);
    this.box(x * side, 0.008, z, w * 2 - 0.08, 0.008, d * 2 - 0.08, limestone);
    for (const s of [-1, 1]) {
      for (const inset of [0.06, 0.2]) {
        const edge = inset === 0.06 ? 0.084 : 0.024;
        const dx = across ? 0 : s * (w - inset),
          dz = across ? s * (d - inset) : 0;
        this.box(
          x * side + dx,
          0.012,
          z + dz,
          across ? 2 * w - 0.04 : edge,
          0.012,
          across ? edge : 2 * d - 0.04,
          bronze,
          metal,
        );
      }
    }
  }
  mesh(mat: T.Material) {
    const mesh = new T.Mesh(mergeGeometries(this.parts), mat);
    this.parts = [];
    return mesh;
  }
}

function basin(m: Mason, f: Mason, rect: Footprint, halfWidth: number, south: number, north: number) {
  const [, z, x, d] = rect;
  f.slab(0, z, x * 2, d * 2, 0x345057, water);
  for (const s of [-1, 1]) {
    f.slab(s * (x + halfWidth) * 0.5, z, halfWidth - x, 2 * d);
    m.box(s * x, 0.092, z, 0.21, 0.184, 2 * d + 0.18, dark);
    m.box(s * x, 0.189, z, 0.094, 0.012, 2 * d + 0.19, bronze, metal);
    m.box(0, 0.092, z + s * d, x * 2, 0.184, 0.21, dark);
    m.box(0, 0.189, z + s * d, x * 2, 0.012, 0.094, bronze, metal);
    // A pale arris picks up the return from the sheet at a grazing angle.
    if (z > -42) {
      m.box(0, 0.177, z + s * (d + 0.074), x * 2 + 0.16, 0.035, 0.092, limestone);
      m.box(s * (x + 0.074), 0.177, z, 0.092, 0.035, 2 * d, limestone);
    }
    // A deeply recessed drainage channel with a brass lip.
    m.box(s * (x + 0.22), 0.004, z, 0.15, 0.008, 2 * d, iron, metal);
    for (let i = -Math.floor(d / 0.16); i <= d / 0.16; i++) {
      m.box(s * (x + 0.22), 0.011, z + i * 0.16, 0.16, 0.012, 0.025, bronze, metal);
    }
  }
  f.slab(0, (south + z + d) / 2, halfWidth * 2, south - z - d);
  f.slab(0, (north + z - d) / 2, halfWidth * 2, z - d - north);
}

const V = T.Vector3;
function projector(m: Mason) {
  const direction = sheet.clone().sub(lens).normalize();
  const axis = (s: number) => lens.clone().addScaledVector(direction, s);
  m.tube(axis(-0.84), axis(-0.11), 0.48, iron);
  m.tube(axis(-0.26), axis(-0.04), 0.33, 0x966530);
  m.tube(axis(-0.075), axis(-0.003), 0.28, iron);
  m.tube(axis(-0.008), axis(0), 0.22, 0x274343, glass);
  for (let i = 0; i < 5; i++) {
    const t = -0.71 + 0.077 * i;
    m.tube(axis(t), axis(t + 0.032), 0.54, 0x725336);
  }
  for (const s of [-1, 1]) {
    m.box(0.57 * s, 4.8, -26.23, 0.12, 1.08, 0.57, iron, metal);
    m.box(0.57 * s, 4.8, -26.51, 0.055, 0.94, 0.13, bronze, metal);
  }
}

function rainVault(m: Mason, f: Mason) {
  // A low throat cuts the north wall. The far end carries the projector.
  f.slab(0, -22.5, 4.4, 7);
  // The hall and the projector wall already line the two ends.
  const centre = (-25.88 - 19.2) / 2,
    length = 25.88 - 19.2;
  for (const s of [-1, 1]) {
    m.box(s * 2.35, 2, centre, 0.3, 4, length, concrete);
    m.box(s * 2.15, 0.16, -22.5, 0.11, 0.32, 7, dark);
    m.box(s * 2.09, 0.32, -22.5, 0.045, 0.02, 7, bronze, metal);
    m.box(s * 7.42, 2, -25.94, 10.44, 4, 0.12, concrete);
  }
  m.box(0, 4.15, centre, 4.4, 0.3, length, dark);
  m.box(0, 11.02, -25.94, 25, 14.04, 0.12, concrete);
  projector(m);
  m.tread(thresholds.projector);

  const spring = 5.28,
    radius = 12.5;
  m.arch(spring, -37.5, radius, 23, dark);
  for (let i = 0; i <= 6; i++) {
    const z = -26.14 - i * 3.78;
    m.rib(spring, z, radius - 0.015, 0.305, concrete, 0);
    for (const s of [-1, 1]) {
      m.rib(spring, z + s * 0.24, radius - 0.168, 0.039);
      m.box(s * 12.36, spring * 0.5, z, 0.34, spring, 0.59, concrete);
      m.box(s * 12.16, spring * 0.5, z, 0.06, spring, 0.138, bronze, metal);
    }
  }
  for (const s of [-1, 1]) {
    const wall = (low: number, high: number) => {
      const centre = (low + high) * 0.5,
        span = high - low;
      m.box(s * 12.59, spring * 0.5, centre, 0.18, spring, span, dark);
      m.box(s * 12.36, 0.42, centre, 0.39, 0.84, span, concrete);
      for (let y = 0; y < 5; y++) m.box(s * 12.28, 0.97 + y * 0.09, centre, 0.19, 0.05, span, iron, metal);
    };
    if (s < 0) wall(-49, -26);
    else {
      const mid = axisZ(fold.west);
      wall(-49, mid - fold.aperture);
      wall(mid + fold.aperture, -26);
      m.box(12.59, (spring + fold.ceiling) / 2, mid, 0.18, spring - fold.ceiling, 2 * fold.aperture, dark);
      for (const end of [-1, 1]) {
        const side = mid + end * (fold.aperture + 0.024);
        m.box(12.39, 2.52, side, 0.24, 5.04, 0.048, bronze, metal);
      }
    }
    m.box(s * 12.36, spring, -37.5, 0.44, 0.28, 23, concrete);
    m.box(s * 12.13, spring - 0.08, -37.5, 0.042, 0.062, 23, bronze, metal);
    m.box(s * 11.68, 2, -49.5, 1.64, 4, 1, dark);
    for (const x of [6.76, 10.84]) {
      m.box(s * x, 2.1, -48.96, 0.21, 4.2, 0.3, concrete);
      m.box(s * x, 2.1, -48.8, 0.051, 4.2, 0.045, bronze, metal);
    }
    f.slab(s * 8.8, -49.5, 4.12, 1);
    m.tread(thresholds.jets, s);
  }
  m.box(0, 10.99, -49.5, 25, 14, 1, dark);
  m.box(0, 2, -49.5, 13.5, 4, 1, dark);
  m.box(0, 8.36, absorber - 0.04, 12.88, 12.48, 0.08, 0x434748, finish.absorber);
  for (const x of [-6.48, 6.48]) m.box(x, 8.36, absorber, 0.067, 12.62, 0.08, bronze, metal);
  for (const y of [2.09, 14.63]) m.box(0, y, absorber, 12.96, 0.067, 0.08, bronze, metal);

  // The slot and feed pipes sit above the highest steering angle.
  m.box(0, head + 0.23, sheet.z, 11.46, 0.46, 0.54, iron, metal);
  m.box(0, head + 0.024, sheet.z, 11.25, 0.049, 0.22, bronze, metal);
  for (const s of [-1, 1]) {
    m.box(0, head + 0.37, sheet.z + s * 0.275, 11.5, 0.064, 0.05, bronze, metal);
    m.tube(new V(5.8 * s, head + 0.22, sheet.z), new V(10.08 * s, head + 0.22, sheet.z), 0.178, 0x775235);
    m.tube(new V(5.52 * s, head + 0.45, sheet.z), new V(5.52 * s, 16.53, sheet.z), 0.082, iron);
    for (const x of [5.82, 6.18, 7.88, 9.42])
      m.tube(
        new V(s * x - 0.08, head + 0.22, sheet.z),
        new V(s * x + 0.08, head + 0.22, sheet.z),
        0.223,
        iron,
      );
  }
  basin(m, f, pool, 12.5, -26, -49);
  m.tread(wetStop);
}

export function vaults(material: T.ShaderMaterial) {
  const m = new Mason(),
    f = new Mason();
  rainVault(m, f);
  const rain = m.mesh(material);
  // Further vaults sit behind the paired openings. Each threshold blocks
  // the next source from the initial axial view.
  plumbing(m);
  const [offset, z, width, depth] = channel;
  f.slab(0, z, (offset - width) * 2, depth * 2);
  f.slab(0, -51.6, 24, 3.2);
  f.slab(0, -62.4, 24, 3.2);
  for (const s of [-1, 1]) {
    f.slab(s * offset, z, width * 2, depth * 2, 0x4a4b41, water);
    f.slab(s * 8.875, z, 6.25, depth * 2);
    for (const dir of [-1, 1]) {
      const x = s * offset + dir * width;
      m.box(x, 0.081, z, 0.16, 0.162, depth * 2, dark);
      m.box(x, 0.166, z, 0.068, 0.015, depth * 2, bronze, metal);
      m.box(s * offset, 0.081, z + dir * depth, width * 2 + 0.16, 0.162, 0.16, dark);
      m.box(s * offset, 0.166, z + dir * depth, width * 2 + 0.16, 0.015, 0.068, bronze, metal);
    }
    if (s > 0) m.box(12.1, 5, -57, 0.2, 10, 14, concrete);
    else {
      m.box(-12.1, 7, -57, 0.2, 6, 14, concrete);
      for (const d of [-1, 1]) {
        m.box(-12.1, 2, -57 + d * 4.6, 0.2, 4, 4.8, concrete);
        m.box(-11.98, 2, -57 + d * 2.25, 0.075, 4, 0.1, bronze, metal);
      }
    }
    m.box(s * 7.1, 2, -65.5, 9.8, 4, 3, dark);
    m.box(s * 2.35, 2, -64, 0.3, 4, 0.37, concrete);
    m.box(s * 2.225, 2, -63.8, 0.05, 4, 0.09, bronze, metal);
    for (let i = 0; i < 6; i++) {
      const x = 2.74 + i * 0.154;
      m.box(s * x, 5, -63.87, 0.096, 10, 0.26, concrete);
      m.box(s * x, 5, -50.13, 0.096, 10, 0.26, concrete);
    }
    for (let i = 0; i < 8; i++) {
      const z = -50.56 - 1.83 * i;
      if (s < 0 && Math.abs(z + 57) < 2.5) continue;
      m.box(s * 11.87, 5, z, 0.26, 10, 0.22, dark);
      m.box(s * 11.7, 5, z, 0.07, 10, 0.08, bronze, metal);
    }
  }
  for (const z of [-51.24, -57, -62.76]) {
    m.box(0, 9.84, z, 24, 0.32, 0.27, concrete);
    m.box(0, 9.66, z, 24, 0.048, 0.12, bronze, metal);
  }
  m.box(0, 10.1, -57, 24, 0.2, 14, dark);
  m.box(0, 7, -65.5, 24, 6, 3, dark);
  f.slab(0, -65.5, 4.4, 3);
  m.tread(thresholds.jetReturn);
  const gallery = m.mesh(material);
  // A low folded approach to the grating. The blue strip beyond the
  // second corner is seen in the first silver plate from the jet aisle.
  f.slab(0, -71.4, 4.4, 8.8);
  f.slab(4.4, -78, 13.2, 4.4);
  m.box(0, 4.12, -71.4, 4.4, 0.24, 8.8, dark);
  m.box(4.4, 4.12, -78, 13.2, 0.24, 4.4, dark);
  m.box(-2.32, 2, -73.6, 0.24, 4, 13.2, concrete);
  m.box(2.32, 2, -71.4, 0.24, 4, 8.8, concrete);
  m.box(4.4, 2, -80.32, 13.2, 4, 0.24, concrete);
  m.box(6.6, 2, -75.68, 8.8, 4, 0.24, concrete);
  for (const s of [-1, 1]) {
    m.box(s * 2.15, 0.095, -71.4, 0.1, 0.19, 8.8, dark);
    m.box(s * 2.14, 0.197, -71.4, 0.06, 0.014, 8.8, bronze, metal);
  }
  return { rain, gallery, bend: m.mesh(material), floor: f.mesh(material) };
}
