import * as T from 'three';
import { Mason } from './vault.ts';
import { courtPaving } from './courtFloor.ts';
import { relay } from './relayOptics.ts';
import { court, well } from './courtPlan.ts';

const { x, z } = court;
const { radius, depth, axis, stop } = well;
const bronze = 0xc69a57,
  iron = 0x34363b,
  ceramic = 0xe6dcc6;
const brass = 1,
  enamel = 12,
  witness = 7,
  glass = 13;

// Coaxial up to the common collection objective. The enclosed head
// rejects the remaining pump and sorts the two wavelength bands.
// Both cameras look back into the head along transverse rails.
export function cassette(m: Mason, sides: number) {
  courtPaving(m, sides);
  const circle = (r: number, y: number, c: number, kind: number) => {
    m.add(new T.CircleGeometry(r, sides).rotateX(-Math.PI / 2), x, y, z, c, kind);
  };
  const lip = (r: number, w: number, y: number, c: number) => {
    m.add(new T.RingGeometry(r - w, r, sides).rotateX(-Math.PI / 2), x, y, z, c, brass);
  };
  const lining = (r: number, a: number, b: number, c: number, k: number) => {
    m.add(new T.CylinderGeometry(r, r, b - a, sides, 1, true), x, (a + b) * 0.5, z, c, k);
  };
  lining(radius, -depth, 0, 0xcac0a6, enamel);
  lining(radius - 0.002, -well.glass - 0.024, 0, iron, brass);
  lip(radius + 0.094, 0.102, 0.001, iron);
  lip(radius + 0.076, 0.066, 0.002, bronze);
  lip(radius, 0.044, -well.glass - 0.001, bronze);
  circle(radius, -depth, 0xbfb8a9, enamel);
  lip(radius - 0.018, 0.07, -depth + 0.002, bronze);

  // The head and the alignment blocks bolt down independently. A
  // recessed hex socket is cut into each retaining screw.
  function screw(u: number, v: number, seat: number) {
    const hex = new T.CylinderGeometry(0.013, 0.013, 0.003, 6);
    m.add(new T.CylinderGeometry(0.025, 0.027, 0.01, 24), x + u, seat + 0.005, z + v, bronze, brass);
    m.add(hex, x + u, seat + 0.009, z + v, iron, brass);
  }
  function barrel(a: number, b: number, r: number, c: number, kind = brass) {
    const g = new T.CylinderGeometry(r, r, b - a, 72).rotateX(Math.PI / 2);
    m.add(g, x, axis, z + (a + b) / 2, c, kind);
  }
  function foot(u: number, v: number, w: number, l: number, base: number) {
    const height = base + depth;
    m.box(x + u, -depth + height / 2, z + v, w, height, l, iron, brass);
    m.box(x + u, -depth + 0.014, z + v, w + 0.046, 0.028, l + 0.046, bronze, brass);
  }
  // Heat sink, laser head and exit window.
  barrel(-1.61, -1.02, 0.18, ceramic, enamel);
  barrel(-1.02, -0.82, 0.094, iron);
  for (const a of [-1.6, -1.52, -1.08, -1.025]) barrel(a - 0.014, a + 0.014, 0.194, bronze);
  for (let i = 0; i < 8; i++) barrel(-1.5 + i * 0.035, -1.485 + i * 0.035, 0.195, iron);
  barrel(-0.915, -0.88, 0.103, bronze);
  barrel(well.exit - 0.006, well.exit, 0.039, 0x0c0b10, witness);
  foot(0, -1.31, 0.26, 0.45, axis - 0.11);
  // The rotating half-wave plate and polarizing cube have open
  // ports. Light rejected at the cube crosses to a separate dump.
  const rotor = well.rotor;
  for (const r of [0.038, 0.104]) {
    m.add(
      new T.CylinderGeometry(r, r, 0.092, 48, 1, true).rotateX(Math.PI / 2),
      x,
      axis,
      z + rotor,
      iron,
      brass,
    );
  }
  for (const f of [-1, 1])
    m.add(new T.RingGeometry(0.038, 0.104, 48), x, axis, z + rotor + f * 0.046, bronze, brass);
  for (const angle of [0, Math.PI]) {
    m.add(
      new T.CylinderGeometry(0.106, 0.106, 0.066, 14, 1, true, angle - 0.143, 0.286).rotateX(Math.PI / 2),
      x,
      axis,
      z + rotor,
      ceramic,
      14,
    );
  }
  foot(0, rotor, 0.11, 0.08, axis - 0.084);
  for (const f of [-1, 1]) {
    m.add(new T.RingGeometry(0.032, 0.077, 48), x, axis, z + stop + f * 0.076, bronze, brass);
    m.box(x, axis + f * 0.082, z + stop, 0.164, 0.014, 0.164, iron, brass);
    for (const k of [-1, 1])
      m.box(x + f * 0.066, axis, z + stop + k * 0.066, 0.022, 0.15, 0.022, iron, brass);
  }
  m.add(new T.RingGeometry(0.03, 0.077, 48).rotateY(Math.PI / 2), x + 0.076, axis, z + stop, bronze, brass);
  m.box(x - 0.078, axis, z + stop, 0.01, 0.15, 0.15, iron, brass);
  foot(0, stop, 0.135, 0.124, axis - 0.08);
  const trap = well.dump;
  function cross(a: number, b: number, r: number, c: number, kind = brass) {
    m.add(
      new T.CylinderGeometry(r, r, b - a, 72).rotateZ(Math.PI / 2),
      x + (a + b) / 2,
      axis,
      z + stop,
      c,
      kind,
    );
  }
  cross(trap, trap + 0.36, 0.163, iron);
  for (let i = 0; i < 8; i++) cross(trap + 0.042 * i, trap + 0.042 * i + 0.017, 0.184, bronze);
  cross(trap - 0.003, trap, 0.045, 0x211c23, 15);
  foot(trap + 0.177, stop, 0.26, 0.23, axis - 0.126);

  // The press ring surrounds the 1 mm crystal. The free-space cone
  // through the objective must clear the mount at its widest angle.
  barrel(well.crystal, well.crystal + 0.001, 0.016, 0xebe4da, witness);
  for (const s of [-1, 1]) {
    m.add(
      new T.RingGeometry(0.016, 0.067, 64),
      x,
      axis,
      z + well.crystal + 0.0005 + s * 0.016,
      bronze,
      brass,
    );
  }
  for (const r of [0.016, 0.067]) {
    m.add(
      new T.CylinderGeometry(r, r, 0.032, 64, 1, true).rotateX(Math.PI / 2),
      x,
      axis,
      z + well.crystal + 0.0005,
      iron,
      brass,
    );
  }
  foot(0, well.crystal, 0.07, 0.032, axis - 0.047);
  // Fine pitch and yaw adjustments on the crystal holder.
  for (const a of [0, Math.PI / 2]) {
    const radial = new T.Vector3(Math.sin(a), Math.cos(a), 0);
    const origin = new T.Vector3(x, axis, z + well.crystal);
    const at = (d: number) => origin.clone().addScaledVector(radial, d);
    m.tube(at(0.06), at(0.118), 0.008, bronze, brass);
    m.tube(at(0.1), at(0.137), 0.018, iron, brass);
    m.tube(at(0.122), at(0.145), 0.02, bronze, brass);
  }
  const { objective, clear } = well;
  m.add(new T.CircleGeometry(clear, 96), x, axis, z + objective, 0x456676, glass);
  m.add(new T.RingGeometry(clear, clear + 0.022, 96), x, axis, z + objective, bronze, brass);
  m.add(
    new T.CylinderGeometry(clear + 0.022, clear + 0.022, 0.15, 96, 1, true).rotateX(Math.PI / 2),
    x,
    axis,
    z + objective + 0.075,
    iron,
    brass,
  );
  barrel(objective + 0.035, objective + 0.056, clear + 0.023, bronze);

  const along = well.branch;
  m.box(x, axis, z + along, 0.548, 0.423, 0.59, iron, brass);
  m.box(x, axis + 0.218, z + along, 0.56, 0.022, 0.6, bronze, brass);
  m.box(x, axis + 0.233, z + along, 0.522, 0.012, 0.562, ceramic, enamel);
  for (const s of [-1, 1]) for (const t of [-1, 1]) screw(0.213 * s, along + 0.23 * t, axis + 0.239);
  foot(0, along, 0.49, 0.5, axis - 0.19);
  barrel(along + 0.29, along + 0.58, 0.135, iron);
  for (let i = 0; i < 6; i++) barrel(along + 0.32 + i * 0.043, along + 0.34 + i * 0.043, 0.159, bronze);
  // Each camera docks directly into its own upward-facing projector.
  // The small glass on the camera receives a copy of the valve image.
  for (const side of [-1, 1]) {
    const tube = (a: number, b: number, r: number, c: number, k = brass) => {
      m.add(
        new T.CylinderGeometry(r, r, b - a, 80).rotateZ(Math.PI / 2),
        x + side * (a + b) * 0.5,
        axis,
        z + along,
        c,
        k,
      );
    };
    tube(0.27, 0.93, 0.127, iron);
    tube(0.362, 0.56, 0.138, ceramic, enamel);
    tube(0.68, 0.785, 0.142, bronze);
    tube(0.93, 1.43, 0.224, ceramic, enamel);
    for (const a of [0.284, 0.562, 0.89]) tube(a, a + 0.032, 0.152, bronze);
    for (const a of [0.94, 1, 1.36, 1.41]) tube(a, a + 0.026, 0.235, bronze);
    foot(side * 1.17, along, 0.38, 0.32, axis - 0.15);
    // Compression collars and a retaining saddle on each camera.
    for (const a of [0.976, 1.353]) {
      tube(a, a + 0.008, 0.239, iron);
      tube(a + 0.008, a + 0.015, 0.24, bronze);
    }
    m.box(x + side * 1.17, -depth + 0.025, z + along, 0.465, 0.0556, 0.59, iron, brass);
    for (const s of [-1, 1])
      for (const t of [-1, 1]) screw(side * 1.17 + s * 0.186, along + t * 0.25, -depth + 0.0528);
    tube(1.43, 1.538, 0.092, iron);
    tube(1.443, 1.463, 0.105, bronze);
    const vertical = (u: number, a: number, b: number, r: number, c: number, k = brass) => {
      m.add(new T.CylinderGeometry(r, r, b - a, 80), x + side * u, (a + b) * 0.5, z + along, c, k);
    };
    const face = (u: number, y: number, r: number, c: number, k: number) => {
      m.add(new T.CircleGeometry(r, 96).rotateX(-Math.PI / 2), x + side * u, y, z + along, c, k);
    };
    const { witness: l, inspection: r, offset, pupil, exit } = relay;
    // A circular ground glass and a thin pressure ring. The four
    // recesses are outside the active face, level with the cover.
    vertical(l, -0.283, -0.178, r + 0.019, iron);
    vertical(l, -0.18, -0.171, r + 0.018, bronze);
    vertical(l, -0.171, -0.165, r + 0.008, iron);
    face(l, -0.164, r, 0x354144, 16);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI * 0.25;
      m.add(
        new T.CylinderGeometry(0.004, 0.004, 0.0015, 6),
        x + side * l + (r + 0.013) * Math.cos(a),
        -0.171,
        z + along + (r + 0.013) * Math.sin(a),
        iron,
        brass,
      );
    }
    // A straight-through objective with a decentered image. The
    // barrel terminates below the exit plane to clear marginal rays.
    vertical(offset, -depth, -depth + 0.04, 0.159, bronze);
    vertical(offset, -depth + 0.04, exit - 0.002, 0.136, iron);
    for (let j = 0; j < 8; j++) {
      const a = -depth + 0.05 + j * 0.021;
      vertical(offset, a, a + 0.008, 0.154, bronze);
    }
    vertical(offset, axis - 0.065, axis + 0.065, 0.143, ceramic, enamel);
    vertical(offset, axis + 0.067, axis + 0.087, 0.147, bronze);
    vertical(offset, exit - 0.181, exit - 0.109, 0.146, bronze);
    for (let j = 0; j < 3; j++) {
      const a = exit - 0.1 + j * 0.029;
      vertical(offset, a, a + 0.013, 0.142, bronze);
    }
    vertical(offset, exit - 0.007, exit - 0.001, pupil + 0.014, 0x101419);
    face(offset, exit, pupil, 0x213342, 17);
  }
}
