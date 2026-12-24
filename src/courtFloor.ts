import * as T from 'three';
import type { Mason } from './vault.ts';
import { court, tracks, well } from './courtPlan.ts';
import { homePlate, stairX, doorWidth } from './route.ts';

// A fixed strip points down the line of sight to the mirror in the
// return passage. A visitor can carry any selected exposure to the
// instrument without pressing another plate. The strip narrows at
// the circular glass so the straight gallery still crosses every tread.
const span = Math.hypot(court.x - homePlate.axisX, court.z - homePlate.axisZ);
export const aisle = {
  x: (court.x - homePlate.axisX) / span,
  z: (court.z - homePlate.axisZ) / span,
  width: 1.105,
  taper: 0.358,
};
// At the return doorway the reflection axis runs close to the right
// jamb. Carry the inlay on to the sill with room for its edge trim.
const sill = (court.z + 8) / aisle.z;
const halfAtDoor = (stairX + doorWidth - 0.11 - (court.x - sill * aisle.x)) * aisle.z;
export const strip = 26;
export const pavingColour = 0x343b3e;
export const travel = 0.009;
export function halfAisle(r: number) {
  return Math.min(aisle.width, aisle.taper * r);
}
export function gapFromAisle(u: number, v: number) {
  const r = Math.hypot(u, v);
  const width =
    v < 0
      ? T.MathUtils.lerp(halfAisle(r), halfAtDoor, T.MathUtils.smoothstep(r, tracks[0]!, sill))
      : halfAisle(r);
  return Math.abs(u * aisle.z - v * aisle.x) - width;
}
export function floorContact(x: number, z: number) {
  const u = x - court.x,
    v = z - court.z;
  const r = Math.hypot(u, v);
  return { r, gap: gapFromAisle(u, v), clear: r < well.radius };
}

// Radial meshes follow the same boundaries as the pressure controller.
// Leave a narrow open joint so the moving bands clear the fixed paving.
export function courtPaving(m: Mason, sides: number) {
  const pavement = new T.Shape();
  pavement.moveTo(-12, -12).lineTo(12, -12).lineTo(12, 12).lineTo(-12, 12).closePath();
  const hole = new T.Path();
  hole.absarc(0, 0, tracks[0]! + 0.004, 0, Math.PI * 2, true);
  pavement.holes.push(hole);
  m.add(new T.ShapeGeometry(pavement, sides / 2).rotateX(-Math.PI / 2), court.x, 0, court.z, 0x777571, 3);
  m.add(
    new T.RingGeometry(well.radius, tracks[0]! + 0.035, sides).rotateX(-Math.PI / 2),
    court.x,
    -0.014,
    court.z,
    0x141518,
    3,
  );
  const angle = Math.atan2(aisle.x, aisle.z);
  const axis = (r: number) => Math.asin(halfAisle(r) / r);
  for (const [course, outer] of tracks.entries()) {
    const inner = tracks[course + 1] ?? well.radius;
    const rings = Math.max(2, Math.ceil((outer - inner) / 0.075));
    // Both sides of the diameter are independently supported. Each
    // annular pair drives a single selector under the floor.
    for (const direction of [0, Math.PI])
      for (const fixed of [true, false]) {
        const segments = fixed ? 40 : 144;
        const geometry = new T.PlaneGeometry(1, 1, segments, rings);
        const points = geometry.attributes.position!;
        const normals = geometry.attributes.normal!;
        for (let j = 0; j <= rings; j++) {
          const r = T.MathUtils.lerp(
            inner + (fixed ? 0.0001 : 0.005),
            outer - (fixed ? 0.0001 : 0.005),
            j / rings,
          );
          const limit = axis(r);
          const lo = fixed ? -limit : limit + 0.009 / r;
          const hi = fixed ? limit : Math.PI - limit - 0.009 / r;
          for (let i = 0; i <= segments; i++) {
            const a = angle + direction + T.MathUtils.lerp(lo, hi, i / segments);
            const k = j * (segments + 1) + i;
            points.setXYZ(k, r * Math.sin(a), 0, r * Math.cos(a));
            normals.setXYZ(k, 0, 1, 0);
          }
        }
        m.add(geometry, court.x, 0, court.z, fixed ? pavingColour : 0x928e84, fixed ? strip : 20 + course);
      }
  }
}

export const inlaid = `
float aisleEdge(vec2 v){
  float r=length(v);
  float halfWidth=min(${aisle.width},${aisle.taper}*r);
  if(v.y<0.)halfWidth=mix(halfWidth,${halfAtDoor},smoothstep(${tracks[0]},${sill},r));
  return abs(dot(v,vec2(${aisle.z},-${aisle.x})))-halfWidth;
}
`;
