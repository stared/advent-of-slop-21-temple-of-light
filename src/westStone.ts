import * as T from 'three';
import { enclosure } from './radiosity.ts';
import { Mason } from './vault.ts';
import { thresholds } from './route.ts';
import { fieldStop, obscura, hallMouth, domeMouth, amberMouth, darkMouth } from './westPlan.ts';

const stone = 0x938776,
  ash = 0x56534d,
  receiver = 0xe3ded3,
  bronze = 0xb88153,
  black = 0x201e1c;
const entrance = 6,
  amber = 7,
  plaster = 4,
  paving = 2;

// All reveals have actual openings, including the two small rectangular
// field stops and the pierced black foil set midway through the wall.
function diaphragm(m: Mason) {
  const { aperture: h, clearance: r, radius } = obscura;
  function metal(z: number, hole: T.Path, colour: number) {
    const s = new T.Shape();
    s.moveTo(-r, -r);
    s.lineTo(r, -r);
    s.lineTo(r, r);
    s.lineTo(-r, r);
    s.closePath();
    s.holes.push(hole);
    m.add(new T.ShapeGeometry(s, 80), h.x, h.y, h.z + z, colour, 1);
  }
  const bore = new T.Path();
  bore.absarc(0, 0, radius, 0, Math.PI * 2, true);
  metal(0, bore, black);
  for (const s of [-1, 1]) {
    if (s < 0) metal(-obscura.stop.distance, fieldStop(-1), bronze);
    // The front plate is lit by and batched with the entrance hall.
    m.box(h.x + s * (r + 0.01), h.y, h.z, 0.02, 2 * r, 0.242, black);
    m.box(h.x, h.y + s * (r + 0.01), h.z, 2 * r, 0.02, 0.242, black);
  }
  // An optical window to sample the radiance in the direction of the
  // eye when it looks back through the small opening from inside.
  m.add(new T.CircleGeometry(radius, 80).rotateY(Math.PI), h.x, h.y, h.z - 0.0005, black, 5);
}

export function westStone(material: T.Material) {
  const m = new Mason();
  const { west, east, north, south, height, aperture: h, clearance: r } = obscura;
  const lintel = hallMouth.height;
  const { face, bake } = enclosure(m);
  const w = (x: number, z0: number, z1: number, low = 0, high = lintel, c = stone, k = 0) => {
    const inward = x === west || x === -23.2 || x === -18.6 || x === -29.6;
    face('x', x, inward ? 1 : -1, z0, z1, low, high, c, k);
  };
  const b = (z: number, x0: number, x1: number, low = 0, high = lintel, c = stone, k = 0) => {
    const inward = z === north || z === -14.6 || z === -23.3 || z === -34.8;
    face('z', z, inward ? 1 : -1, x0, x1, low, high, c, k, k === plaster ? 2 : -1);
  };
  const slab = (x0: number, x1: number, z0: number, z1: number, k: number, top = lintel) => {
    face('y', 0, 1, x0, x1, z0, z1, k === paving ? 0x777065 : ash, k);
    face('y', top, -1, x0, x1, z0, z1, ash, k);
  };
  // Two light traps, each in three lengths with clear headroom.
  slab(-23.2, -20, -23.3, -11.4, entrance);
  slab(-20, -15, -14.6, -11.4, entrance);
  slab(-20, west, -23.3, -20.1, entrance);
  w(-23.2, -23.3, -11.4, 0, lintel, stone, entrance);
  w(-20, -20.1, -14.6, 0, lintel, stone, entrance);
  b(-11.4, -23.2, -15, 0, lintel, stone, entrance);
  b(-14.6, -20, -15, 0, lintel, stone, entrance);
  b(-23.3, -23.2, west, 0, lintel, stone, entrance);
  b(-20.1, -20, west, 0, lintel, stone, entrance);
  slab(-18.6, -15.4, -34.8, north, amber);
  slab(-26.4, -18.6, -34.8, -31.6, amber);
  slab(-29.6, -26.4, -42, -31.6, amber);
  w(-18.6, -31.6, north, 0, lintel, stone, amber);
  w(-15.4, -34.8, north, 0, lintel, stone, amber);
  b(-34.8, -26.4, -15.4, 0, lintel, stone, amber);
  b(-31.6, -29.6, -18.6, 0, lintel, stone, amber);
  w(-29.6, -42, -31.6, 0, lintel, stone, amber);
  w(-26.4, -42, -34.8, 0, lintel, stone, amber);
  m.tread(thresholds.supply);
  m.tread(thresholds.southMirror);
  // A continuous pale north wall. The opening to the dome cuts only
  // the extreme edge of the field. The projection can spill onto the floor.
  slab(west, east, north, south, paving, height);
  w(west, north, -23.3, 0, height);
  w(west, -20.1, south, 0, height);
  w(west, -23.3, -20.1, lintel, height);
  w(east, north, south, 0, height, ash);
  b(north, west, -18.6, 0, height, receiver, plaster);
  b(north, -18.6, -15.4, lintel, height, receiver, plaster);
  b(north, -15.4, east, 0, height, receiver, plaster);
  b(south, west, h.x - r, 0, height, ash);
  b(south, h.x + r, east, 0, height, ash);
  b(south, h.x - r, h.x + r, 0, h.y - r, ash);
  b(south, h.x - r, h.x + r, h.y + r, height, ash);
  diaphragm(m);
  // A narrow brass arris protects the corners from foot traffic.
  for (const { x, z, half } of [hallMouth, darkMouth, amberMouth, domeMouth]) {
    const across = x === hallMouth.x || x === darkMouth.x;
    for (const s of [-1, 1]) {
      m.box(
        x + (across ? 0 : s * half),
        lintel / 2,
        z + (across ? s * half : 0),
        0.052,
        lintel,
        0.052,
        bronze,
        1,
      );
    }
    m.box(x, lintel, z, across ? 0.052 : 2 * half, 0.052, across ? 2 * half : 0.052, bronze, 1);
  }
  const floorAt = bake();
  const mesh = m.mesh(material);
  // A separate spring-supported block, clear of the through path.
  m.tread(thresholds.viewing);
  const tread = m.mesh(material);
  const positions = tread.geometry.attributes.position!;
  const light = new Float32Array(positions.count * 3);
  const probe = new T.Vector3();
  for (let i = 0; i < positions.count; i++) {
    floorAt(positions.getX(i), positions.getZ(i), probe).toArray(light, i * 3);
  }
  tread.geometry.setAttribute('exchange', new T.Float32BufferAttribute(light, 3));
  mesh.add(tread);
  mesh.updateMatrixWorld(true);
  return { mesh, floorAt, tread };
}
