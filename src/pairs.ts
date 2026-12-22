import * as T from 'three';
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

// The front surface of the relay is a convex visible-reflecting filter.
// The output point in the geometric model is its on-axis vertex.
export const relay = { curvature: 0.96, radius: 0.372 };
export const sag = relay.curvature - Math.sqrt(relay.curvature ** 2 - relay.radius ** 2);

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

// A pair is counted only if both segments reach the sensor. Use the
// moving coat, faceplate and feet that cast the visible shadows. An
// enclosing volume rejects rays wholly outside the visitor beforehand.
export function mask(person: T.Group) {
  const origin = new T.Vector3(0, detector.launch, detector.sourceZ);
  const ray = new T.Raycaster(origin);
  const hits: T.Intersection[] = [];
  const low = new T.Vector3(),
    high = new T.Vector3();
  const bounds = new T.Box3(low, high);
  return function prepare(): (dx: number, dy: number) => boolean {
    const { x, z } = person.position;
    if (z < detector.z - 0.7 || z > detector.sourceZ + 0.7 || Math.abs(x) > detector.radius + 0.7)
      return () => true;
    person.updateMatrixWorld(true);
    low.set(x - 0.72, 0, z - 0.72);
    high.set(x + 0.72, 2, z + 0.72);
    function blocks(dx: number, offset: number) {
      const dy = lift + cos * offset;
      if (dy > high.y - detector.launch) return false;
      const direction = ray.ray.direction.set(dx, dy, -axial + sin * offset);
      ray.far = direction.length();
      direction.normalize();
      if (!ray.ray.intersectsBox(bounds)) return false;
      hits.length = 0;
      ray.intersectObject(person, true, hits);
      return hits.length !== 0;
    }
    return (dx: number, dy: number) => !blocks(dx, dy) && !blocks(-dx, -dy);
  };
}
