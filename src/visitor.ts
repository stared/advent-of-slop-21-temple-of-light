import * as T from 'three';
import { Mason } from './vault.ts';
import { walkSpeed, runSpeed } from './motion.ts';

const ivory = 0xfff2d9,
  brass = 0xcd9254,
  patina = 0x8e5e3b,
  ink = 0x141920,
  indigo = 0x49525d,
  slate = 0x70747a;
const cloth = 6,
  metal = 11;
function contour(halfX: number, halfY: number, r: number, x = 0) {
  const shape = new T.Shape();
  const a = halfX - r,
    b = halfY - r;
  for (let i = 0; i < 4; i++) {
    const theta = (i * Math.PI) / 2;
    shape.absarc(x + (i === 0 || i === 3 ? a : -a), i < 2 ? b : -b, r, theta, theta + Math.PI / 2, false);
  }
  shape.closePath();
  return shape;
}

function visor(m: Mason) {
  const slab = (half: number, r: number, z: number, depth: number, colour: number, open = false) => {
    const shape = contour(half, half, r);
    if (open) for (const s of [-1, 1]) shape.holes.push(contour(0.022, 0.055, 0.009, s * 0.094));
    const plate = new T.ExtrudeGeometry(shape, {
      depth,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      bevelSegments: 2,
      curveSegments: 2,
    });
    m.add(plate, 0, 0, z, colour, colour === brass ? metal : cloth);
  };
  slab(0.183, 0.054, -0.157, 0.297, indigo);
  slab(0.21, 0.024, -0.181, 0.026, brass);
  slab(0.205, 0.021, -0.19, 0.008, ink);
  slab(0.197, 0.017, -0.206, 0.011, ivory, true);
  // A pair of narrow, recessed sights cut through the enamel.
  for (const s of [-1, 1]) {
    m.box(s * 0.094, 0, -0.196, 0.044, 0.11, 0.004, 0x040608, cloth);
    m.add(
      new T.CylinderGeometry(0.063, 0.063, 0.071, 20).rotateZ(Math.PI / 2),
      s * 0.17,
      0,
      0.008,
      patina,
      metal,
    );
    m.add(
      new T.CylinderGeometry(0.046, 0.046, 0.078, 16).rotateZ(Math.PI / 2),
      s * 0.174,
      0,
      0.008,
      ink,
      cloth,
    );
  }
}

// A heavy pleated coat. Cross sections follow the shoulders, waist
// and flared hem. The folds deepen where the cloth hangs freely.
function coat(m: Mason) {
  const y = [0.453, 0.481, 0.84, 1.052, 1.25, 1.335, 1.412, 1.46];
  const across = [0.304, 0.303, 0.225, 0.204, 0.248, 0.278, 0.219, 0.161];
  const depth = [0.232, 0.233, 0.186, 0.166, 0.183, 0.163, 0.157, 0.148];
  const ribs = 64;
  const geometry = new T.PlaneGeometry(1, 1, ribs, y.length - 1);
  const position = geometry.attributes.position!;
  for (let j = 0; j < y.length; j++) {
    for (let i = 0; i <= ribs; i++) {
      const a = (i * 2 * Math.PI) / ribs;
      const amp = (0.003 + 0.013 * Math.max(0, 1.13 - y[j]!)) * Math.cos(14 * a + 0.36 * j);
      const h = y[j]! - 0.044 * Math.max(0, 1 - y[j]!) * Math.cos(a);
      position.setXYZ(
        j * (ribs + 1) + i,
        Math.sin(a) * (across[j]! + amp),
        h,
        -Math.cos(a) * (depth[j]! + amp),
      );
    }
  }
  geometry.computeVertexNormals();
  // Plane rows rise here, so the front is at z<0.
  m.add(geometry, 0, 0, 0, indigo, cloth);
  m.add(new T.CylinderGeometry(0.187, 0.279, 0.184, 32).scale(1, 1, 0.76), 0, 1.322, 0, slate, cloth);
  m.add(new T.CylinderGeometry(0.276, 0.277, 0.017, 32).scale(1, 1, 0.76), 0, 1.233, 0, patina, metal);
  m.add(new T.CylinderGeometry(0.267, 0.27, 0.005, 32).scale(1, 1, 0.76), 0, 1.246, 0, brass, metal);
  m.add(new T.CylinderGeometry(0.16, 0.18, 0.108, 20), 0, 1.427, 0, ink, cloth);
  for (const s of [-1, 1]) {
    m.tube(new T.Vector3(s * 0.121, 1.397, -0.133), new T.Vector3(0, 1.217, -0.208), 0.009, brass, metal, 8);
  }
  m.add(new T.CylinderGeometry(0.035, 0.035, 0.02, 16).rotateX(Math.PI / 2), 0, 1.217, -0.209, brass, metal);
  m.add(new T.CylinderGeometry(0.025, 0.025, 0.02, 16).rotateX(Math.PI / 2), 0, 1.217, -0.211, ink, cloth);
  m.tube(new T.Vector3(0, 1.182, -0.196), new T.Vector3(0, 1.05, -0.178), 0.006, brass, metal, 8);
}

const down = new T.Vector3(0, -1, 0);
const { lerp, smoothstep } = T.MathUtils;
// Stance is linear in distance travelled. The return curve has the same
// velocity at both contacts, avoiding a snap as the foot takes weight.
export function footfall(phase: number, stride: number, run: number) {
  const support = lerp(0.54, 0.315, run);
  const u = Math.max(0, (phase - support) / (1 - support));
  const lift = Math.sin(u * Math.PI) ** 2;
  return { along: (support * 0.5 - phase + u * u * (3 - 2 * u)) * stride, lift, support };
}

export function visitor(mat: T.Material) {
  const person = new T.Group();
  const m = new Mason();
  function part() {
    const mesh = m.mesh(mat);
    mesh.geometry.computeBoundingBox();
    person.add(mesh);
    return mesh;
  }
  coat(m);
  const mantle = part();
  visor(m);
  const head = part();
  const limbs = [-1, 1].map((s) => {
    m.add(new T.SphereGeometry(0.09, 12, 8), 0, 0.014, 0, indigo, cloth);
    m.add(new T.CylinderGeometry(0.088, 0.063, 0.552, 12), 0, -0.231, 0, indigo, cloth);
    m.add(new T.CylinderGeometry(0.066, 0.079, 0.17, 12), 0, -0.508, 0, slate, cloth);
    for (const y of [-0.585, -0.558])
      m.add(new T.CylinderGeometry(0.078, 0.08, 0.011, 12), 0, y, 0, brass, metal);
    m.add(new T.SphereGeometry(0.062, 10, 7).scale(0.81, 1.49, 1), 0, -0.653, 0, ink, cloth);
    const arm = part();
    m.add(new T.CylinderGeometry(0.09, 0.077, 0.48, 10), 0, -0.215, 0, ink, cloth);
    const thigh = part();
    m.add(new T.CylinderGeometry(0.077, 0.059, 0.452, 12), 0, -0.215, 0, indigo, cloth);
    m.add(new T.CylinderGeometry(0.076, 0.066, 0.247, 12), 0, -0.322, 0, 0x392e2a, cloth);
    m.add(new T.CylinderGeometry(0.078, 0.078, 0.018, 12), 0, -0.203, 0, patina, metal);
    const shin = part();
    m.add(new T.SphereGeometry(1, 12, 8).scale(0.075, 0.067, 0.148), 0, -0.009, -0.058, 0x382e2a, cloth);
    m.add(new T.CylinderGeometry(0.074, 0.073, 0.028, 12).scale(1, 1, 1.93), 0, -0.068, -0.057, ink, cloth);
    const shoe = part();
    return { s, arm, thigh, shin, shoe };
  });

  const hip = new T.Vector3(),
    knee = new T.Vector3(),
    axis = new T.Vector3(),
    pole = new T.Vector3();
  function bone(mesh: T.Mesh, start: T.Vector3, end: T.Vector3) {
    axis.subVectors(end, start);
    mesh.position.copy(start);
    mesh.scale.y = axis.length() / 0.43;
    mesh.quaternion.setFromUnitVectors(down, axis.normalize());
  }
  function place(pitch: number, yaw: number, velocity: T.Vector3, walk: number, stride: number) {
    const speed = velocity.length();
    const run = smoothstep(speed, walkSpeed, runSpeed);
    const pace = smoothstep(speed, 0, walkSpeed);
    const along = (velocity.x * Math.sin(yaw) + velocity.z * Math.cos(yaw)) / Math.max(0.001, speed);
    const side = (velocity.x * Math.cos(yaw) - velocity.z * Math.sin(yaw)) / Math.max(0.001, speed);
    const cycle = walk / (2 * Math.PI);
    const sway = Math.cos(walk) * pace;
    const bob = pace * (0.011 + 0.014 * run) * Math.cos(walk * 2 - 0.25);
    mantle.position.set(0.014 * sway, bob, 0);
    mantle.rotation.y = sway * 0.081;
    head.rotation.x = T.MathUtils.clamp(pitch * 0.81, -0.55, 0.61);
    const bow = Math.max(0, -Math.sin(head.rotation.x));
    head.position.set(0.006 * sway, 1.63 + 0.34 * bob + 0.032 * bow, -0.026 * run - 0.269 * bow);

    for (const { s, arm, thigh, shin, shoe } of limbs) {
      const phase = (cycle + (s > 0 ? 0.5 : 0)) % 1;
      const { along: travel, lift } = footfall(phase, stride, run);
      const offset = pace * travel;
      arm.position.set(mantle.position.x + s * 0.258, 1.32 + bob, 0);
      arm.rotation.set(along * offset * (0.84 + 0.43 * run), 0, s * (0.064 + 0.026 * run));
      shoe.position.set(
        s * 0.107 + offset * side * 0.44,
        0.083 + pace * lift * (0.126 + 0.21 * run),
        offset * along,
      );
      shoe.rotation.x = lift * along * offset * 0.68;
      hip.set(mantle.position.x + s * 0.105, 0.938 - 0.128 * pace - 0.025 * run - bob, 0);
      axis.subVectors(shoe.position, hip);
      const reach = axis.length();
      axis.normalize();
      // The knee bends in the sagittal plane, at the intersection
      // of the spheres centred on the hip and the moving ankle.
      pole.set(0, 0, -1).addScaledVector(axis, axis.z).normalize();
      knee
        .lerpVectors(hip, shoe.position, 0.5)
        .addScaledVector(pole, Math.sqrt(Math.max(0, 0.43 ** 2 - reach ** 2 / 4)));
      bone(thigh, hip, knee);
      bone(shin, knee, shoe.position);
    }
    return Math.atan2(-limbs[0]!.shoe.position.z, 0.68);
  }
  place(0, 0, new T.Vector3(), 0, 1.55);
  return { person, place, limbs, head };
}
