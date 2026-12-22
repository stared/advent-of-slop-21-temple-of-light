// Type II e -> o + e with a normally incident plane wave and narrowband
// filtering at degeneracy. Lengths inside the crystal are in micrometres.
export const pump = 0.405;
export const daughter = 2 * pump;
export const cut = (42.6 * Math.PI) / 180;
export const thickness = 1400;
export const detector = {
  height: 5.52,
  launch: 3.04,
  sourceZ: -68.32,
  z: -86.4,
  radius: 5.26,
  angularGain: 1.92,
  pitch: 0.012,
};

export function indices(wavelength: number) {
  const u = wavelength * wavelength;
  return {
    ordinary: Math.sqrt(2.7359 + 0.01878 / (u - 0.01822) - 0.01354 * u),
    extraordinary: Math.sqrt(2.3753 + 0.01224 / (u - 0.01667) - 0.01516 * u),
  };
}

// Components are in units of the vacuum wave number at the daughter
// wavelength. The optic axis lies in the vertical propagation plane.
export function phaseMatch(angle = cut) {
  const s = Math.sin(angle),
    c = Math.cos(angle);
  const a = indices(pump),
    b = indices(daughter);
  const pumpZ = 2 / Math.hypot(s / a.extraordinary, c / a.ordinary);
  const n2 = b.ordinary * b.ordinary;
  const inv = 1 / (b.extraordinary * b.extraordinary);
  const difference = 1 / n2 - inv;
  const A = inv + difference * c * c;
  function mismatch(x: number, y: number) {
    const r2 = x * x + y * y;
    // The second photon has transverse wave vector (-x,-y).
    const B = -difference * y * c * s;
    const C = r2 * inv + difference * y * y * s * s - 1;
    const ze = (Math.sqrt(B * B - A * C) - B) / A;
    return Math.sqrt(n2 - r2) + ze - pumpZ;
  }
  function probability(x: number, y: number) {
    const argument = (Math.PI * thickness * mismatch(x, y)) / daughter;
    if (Math.abs(argument) < 1e-6) return 1;
    const a = Math.sin(argument) / argument;
    return a * a;
  }
  return { mismatch, probability };
}

export const axial = detector.sourceZ - detector.z;
const lift = detector.height - detector.launch;
export const separation = Math.hypot(axial, lift);
export const elevation = Math.atan2(lift, axial);
const sin = lift / separation,
  cos = axial / separation;
export function pixel(x: number, y: number) {
  return { x, y: detector.height + y * cos, z: detector.z + y * sin };
}
export function intercept(x: number, y: number) {
  // Conserve tangential momentum on leaving the crystal, then use an
  // afocal relay with fixed tangent magnification.
  const scale = (separation * detector.angularGain) / Math.sqrt(1 - x * x - y * y);
  return { x: x * scale, y: y * scale };
}

export function pairSource(random = Math.random) {
  const { probability } = phaseMatch();
  const r = detector.radius;
  return function emit() {
    // Uniform proposals in transverse momentum, accepted in proportion
    // to the finite-thickness phase matching intensity. Both intersections
    // have to be on the circular active area.
    for (;;) {
      const x = (random() - 0.5) * 0.3,
        y = (random() - 0.5) * 0.3;
      if (random() >= probability(x, y)) continue;
      const hit = intercept(x, y);
      if (hit.x * hit.x + hit.y * hit.y <= r * r) return hit;
    }
  };
}

export type VisitorPose = { x: number; z: number; yaw: number; leg: number };

// Test an actual ray segment against boxes in the visitor's local frame.
// The long coat is approximated by a pair of overlapping boxes.
export function mask(visitor: VisitorPose) {
  const { x, z, yaw, leg } = visitor;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const sx = -x * c - (detector.sourceZ - z) * s;
  const sz = -x * s + (detector.sourceZ - z) * c;
  const sy = detector.launch;
  function blocks(dx: number, offset: number) {
    const dy = lift + cos * offset;
    const distance = axial - sin * offset;
    if (dy > 1.86 - sy || z < detector.z - 0.55 || z > detector.sourceZ) return false;
    const k = (detector.sourceZ - z) / distance;
    if (Math.abs(dx * k - x) > 0.71 || sy + dy * k > 2.1) return false;
    const vx = dx * c + distance * s;
    const vz = dx * s - distance * c;
    function slab(
      a: number,
      b: number,
      w: number,
      h: number,
      d: number,
      ox = 0,
      y = sy,
      z = sz,
      vy = dy,
      vzLocal = vz,
    ) {
      let low = 0,
        high = 1;
      // The x and z origin in a box relative to its centre.
      function clip(p: number, v: number, half: number) {
        if (Math.abs(v) < 1e-10) return Math.abs(p) <= half;
        const mid = -p / v,
          delta = half / Math.abs(v);
        low = Math.max(low, mid - delta);
        high = Math.min(high, mid + delta);
        return low < high;
      }
      return clip(sx - ox, vx, w) && clip(y - a, vy, h) && clip(z - b, vzLocal, d);
    }
    if (
      slab(1.63, -0.02, 0.216, 0.215, 0.19) ||
      slab(1.11, 0, 0.32, 0.34, 0.19) ||
      slab(0.66, 0, 0.26, 0.26, 0.26)
    )
      return true;
    for (const side of [-1, 1]) {
      const angle = side * leg;
      const r = Math.cos(angle),
        t = Math.sin(angle);
      const y0 = sy - 0.69;
      if (
        slab(
          -0.32,
          0,
          0.076,
          0.35,
          0.093,
          side * 0.105,
          y0 * r + sz * t,
          sz * r - y0 * t,
          dy * r + vz * t,
          vz * r - dy * t,
        )
      ) {
        return true;
      }
    }
    return false;
  }
  return (dx: number, dy: number) => !blocks(dx, dy) && !blocks(-dx, -dy);
}
