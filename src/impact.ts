import { plume } from './spray.ts';
import * as T from 'three';
import { arches, filled, schedule, span } from './jet.ts';
import { flight, gravity, rainFlux, sheet, speed } from './scan.ts';
import { pool, channel, type Footprint } from './route.ts';

// The visible drops and the forcing of the surface share the same launches.
// Each point represents a small parcel, not a count of individual droplets.
export const cell = 0.05;
export const trayDepth = 0.055;
const hz = 60;
const rainPeriod = flight(0);
const parcels = 65000;
const sprayCount = 620;
const header = 0.43;
const rho = 1000;

export function launches() {
  let seed = 937701;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rain = new Float32Array(parcels * 3);
  for (let i = 0; i < rain.length; i += 3) {
    rain[i] = (random() - 0.5) * 11.04;
    rain[i + 1] = random() * rainPeriod;
    rain[i + 2] = random();
  }
  const spray = Float32Array.from({ length: arches.length * sprayCount * 3 }, random);
  return { rain, spray };
}

export function landingOfRain(x: number, birth: number, fraction: number) {
  const spread = 0.17 * Math.sign(x) * T.MathUtils.smoothstep(Math.abs(x), 3, 5.4);
  const drift = 0.082 * Math.sin(2.4 * x + 2.7 * birth) + 0.108 * Math.cos(2.18 * birth + 0.8 * x) + spread;
  const offset =
    0.072 * Math.sin(4.85 * x + 3.1 * birth) +
    0.042 * Math.sin(10.2 * x - 5.3 * birth) +
    0.12 * Math.sin(0.74 * x + 1.45 * birth);
  return {
    x: x + rainPeriod * (drift + 0.34 * (fraction - 0.5)),
    z: sheet.z + rainPeriod * offset + (fraction - 0.5) * (0.08 + 0.48 * rainPeriod),
  };
}

// Cell-centred, linear shallow-water equations. Each impact supplies a
// pressure impulse m*v/(area*dt), distributed over the splash footprint.
// Zero flux through coping and header. The recirculating drain balances
// the inflow, so pressure redistributes the water without adding volume.
export function tray([cx, cz, w, d]: Footprint, obstacle = false, spray?: ReturnType<typeof plume>) {
  const nx = Math.round((2 * w) / cell),
    nz = Math.round((2 * d) / cell),
    size = nx * nz;
  const height = new Float32Array(size),
    velocity = new Float32Array(size);
  const head = new Float32Array(size),
    pressure = new Float32Array(size);
  const foam = new Float32Array(size),
    previousFoam = new Float32Array(size);
  const x0 = cx - w,
    z0 = cz - d;
  const wet = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const x = x0 + ((i % nx) + 0.5) * cell,
      z = z0 + (Math.floor(i / nx) + 0.5) * cell;
    wet[i] = +(!obstacle || Math.abs(x - span / 2) > header || Math.abs(z - cz) > 3.68);
  }
  const data = new Float32Array(size * 4);
  const texture = new T.DataTexture(data, nx, nz, T.RGBAFormat, T.FloatType);
  texture.needsUpdate = true;
  const gain = (gravity * trayDepth) / (cell * cell * hz);
  const drag = Math.exp(-1.05 / hz);
  function hit(x: number, z: number, momentum: number) {
    const u = Math.floor((x - x0) / cell),
      v = Math.floor((z - z0) / cell);
    if (u < 1 || v < 1 || u >= nx - 1 || v >= nz - 1 || !wet[v * nx + u]) return;
    spray?.splash(x, z, momentum);
    // Renormalize a splash clipped by the solid header.
    let support = 16;
    if (obstacle)
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!wet[(v + dz) * nx + u + dx]) support -= (dx ? 1 : 2) * (dz ? 1 : 2);
        }
    const value = (momentum * hz) / (rho * gravity * cell * cell * support);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const i = (v + dz) * nx + u + dx;
        if (wet[i]) pressure[i]! += value * (dx ? 1 : 2) * (dz ? 1 : 2);
      }
  }
  function tick() {
    for (let i = 0; i < size; i++) head[i] = height[i]! + pressure[i]!;
    // Each face transfers equal and opposite momentum between neighbours.
    for (let i = 0; i < size; i++) {
      if (!wet[i]) continue;
      if ((i + 1) % nx && wet[i + 1]) {
        const v = gain * (head[i + 1]! - head[i]!);
        velocity[i]! += v;
        velocity[i + 1]! -= v;
      }
      if (i + nx < size && wet[i + nx]) {
        const v = gain * (head[i + nx]! - head[i]!);
        velocity[i]! += v;
        velocity[i + nx]! -= v;
      }
    }
    for (let i = 0; i < size; i++) {
      velocity[i]! *= drag;
      height[i]! += velocity[i]! / hz;
      previousFoam[i] = foam[i]!;
      foam[i] = foam[i]! * 0.91 + pressure[i]!;
    }
    pressure.fill(0);
  }
  // Render between the last two completed steps. The linear update
  // lets us recover the previous height from the final velocity. Reuse
  // the head scratch space so the physics state is never interpolated.
  function publish(phase = 1) {
    const lag = (1 - phase) / hz;
    for (let i = 0; i < size; i++) head[i] = height[i]! - velocity[i]! * lag;
    for (let i = 0; i < size; i++) {
      const x = i % nx;
      const left = x > 0 && wet[i - 1] ? i - 1 : i,
        right = x < nx - 1 && wet[i + 1] ? i + 1 : i;
      const back = i >= nx && wet[i - nx] ? i - nx : i,
        front = i + nx < size && wet[i + nx] ? i + nx : i;
      data[4 * i] = (head[left]! - head[right]!) / (2 * cell);
      data[4 * i + 1] = head[i]!;
      data[4 * i + 3] = previousFoam[i]! * (1 - phase) + foam[i]! * phase;
      data[4 * i + 2] = (head[back]! - head[front]!) / (2 * cell);
    }
    texture.needsUpdate = true;
  }
  return { hit, tick, publish, texture, height };
}

export function impacts() {
  const { rain, spray } = launches();
  const rainCloud = plume(-7.5, -43, 15, 5),
    jetCloud = plume(2, -61.5, 4, 9);
  const basin = tray(pool, false, rainCloud),
    trough = tray(channel, true, jetCloud);
  // Sort periodic rain by landing time, so each drop is consumed once
  // even when a frame spans multiple integration steps.
  const sorted = Array.from({ length: parcels }, (_, i) => i * 3).sort((a, b) => rain[b + 1]! - rain[a + 1]!);
  let next = 0,
    cycle = 1,
    rainTick = 0,
    jetTick = 0;
  const drops = Array.from({ length: spray.length / 3 }, (_, i) => {
    const jet = Math.floor(i / sprayCount);
    const angle = spray[3 * i]! * Math.PI * 2;
    const a = spray[3 * i + 2]!;
    const up = 0.45 + 1.64 * a;
    const down = Math.sqrt(up * up + 2 * gravity * 0.52);
    const period = (up + down) / gravity;
    const r = 0.07 + period * (0.61 + a * 0.46);
    return {
      jet,
      period,
      down,
      next: period - (spray[3 * i + 1]! % period),
      x: span / 2 + r * Math.cos(angle),
      z: arches[jet]!.z + r * Math.sin(angle),
    };
  });
  // Parcel mass determines the pressure scale. Spray carries only a
  // small part of the jet, most of which goes down the receiving bell.
  function advance(flow: number, pipes: number) {
    while (rainTick + 1 <= flow * hz + 1e-8) {
      const t = ++rainTick / hz;
      if (t < rainPeriod) continue;
      for (;;) {
        const i = sorted[next]!;
        const birth = cycle * rainPeriod - rain[i + 1]!;
        if (birth + rainPeriod > t) break;
        const x = rain[i]!;
        const p = landingOfRain(x, birth, rain[i + 2]!);
        basin.hit(p.x, p.z, 0.00012 * rainFlux(x, birth) * (speed + gravity * rainPeriod));
        if (++next === parcels) {
          cycle++;
          next = 0;
        }
      }
      basin.tick();
      rainCloud.step(rainTick);
    }
    while (jetTick + 1 <= pipes * hz + 1e-8) {
      const t = ++jetTick / hz;
      for (const drop of drops) {
        if (drop.next > t) continue;
        if (filled(drop.next, drop.jet, schedule[drop.jet]!.duration + drop.period))
          trough.hit(drop.x, drop.z, 0.00086 * drop.down);
        drop.next += drop.period;
      }
      if (t > schedule[0]!.duration) {
        trough.tick();
        jetCloud.step(jetTick);
      }
    }
  }
  function publish(flow: number, pipes: number) {
    if (flow > 0) basin.publish(Math.max(0, flow * hz - rainTick));
    if (pipes > 0) trough.publish(Math.max(0, pipes * hz - jetTick));
  }
  return { rain, spray, basin, trough, advance, publish, rainCloud, jetCloud };
}

// Both stages read the same cell-centred heights and slopes. Float
// textures need explicit interpolation on some WebGL implementations.
export const impactField = `
uniform highp sampler2D rainSurface, jetSurface;
vec4 surfaceAt(highp sampler2D field,vec2 coord){
  ivec2 limit=textureSize(field,0)-1;
  vec2 q=clamp(coord/${cell}-.5,vec2(0.),vec2(limit));
  ivec2 lo=min(ivec2(q),limit-1);
  vec2 f=q-vec2(lo);
  return mix(mix(texelFetch(field,lo,0),texelFetch(field,lo+ivec2(1,0),0),f.x),
             mix(texelFetch(field,lo+ivec2(0,1),0),texelFetch(field,lo+ivec2(1,1),0),f.x),f.y);
}
vec4 disturbance(vec2 at){
  if(at.y>-50.)return surfaceAt(rainSurface,at-vec2(${pool[0] - pool[2]},${pool[1] - pool[3]}));
  if(at.x<0.)return vec4(0.);
  return surfaceAt(jetSurface,at-vec2(${channel[0] - channel[2]},${channel[1] - channel[3]}));
}
`;
