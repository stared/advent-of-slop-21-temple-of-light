import * as T from 'three';
import { type Pair, siteSigma as sigma, colour, imageRadius, meanImage, modes, pairSource } from './pairs.ts';
import { crosses, thresholds } from './route.ts';
import { stroke } from './drive.ts';
import { court, tracks } from './courtPlan.ts';

// Each annulus is a pressure plate. The outer stones integrate every
// shot. Each inward step selects a weaker pump and a longer detector
// hold. Stay to see fresh shots at that setting. Back up to compare.
export const cells = 8192;
export const exposures = [
  { period: 1.9, occupation: 1.8 },
  { period: 2.1, occupation: 0.19 },
  { period: 2.35, occupation: 0.023 },
  { period: 2.6, occupation: 0.0032 },
  { period: 2.95, occupation: 0.00052 },
  { period: 3.65, occupation: 0.000049 },
] as const;
// Invert occupation = sinh²(g), with g proportional to pump field.
export function transmission(occupation: number) {
  return Math.asinh(Math.sqrt(occupation)) ** 2 / Math.asinh(Math.sqrt(exposures[0].occupation)) ** 2;
}
// A half-wave plate rotates the linear pump polarization by 2 theta.
// The splitter sends the complementary component into the side trap.
export function angleFor(occupation: number) {
  return 0.5 * Math.acos(Math.sqrt(transmission(occupation)));
}
export function splitPump(angle: number) {
  return { forward: Math.cos(2 * angle) ** 2, side: Math.sin(2 * angle) ** 2 };
}
const angles = exposures.map((s) => angleFor(s.occupation));
export function exposureClock() {
  let angle = 0,
    from = 0,
    to = 0,
    drive = 0;
  let awake = false,
    station = -1,
    requested = -1,
    light = 0,
    age = 0,
    id = 0;
  return (dt: number, x: number, z: number) => {
    const r = Math.hypot(x - court.x, z - court.z);
    const inside = x > 20 && z > -8;
    if (inside || crosses(x, z, thresholds.counter) || crosses(x, z, thresholds.return)) awake = true;
    if (z < -16 || x < 15) awake = false;
    // The overlap is smaller than the joint between neighbouring
    // stones and prevents chatter on the seam.
    if (inside) {
      while (requested + 1 < tracks.length && r < tracks[requested + 1]! - 0.038) requested++;
      while (requested >= 0 && r > tracks[requested]! + 0.038) requested--;
    } else if (!awake) requested = -1;
    let left = dt;
    while (left > 1e-10) {
      const step = Math.min(left, 1 / 120);
      left -= step;
      // Hold a readable exposure through a fast crossing. A runner can
      // skip intermediate settings without a burst of flashes or a queue
      // of old shots catching up after they stop.
      if (station >= 0 && awake) age += step;
      const change = station !== requested && (!awake || station < 0 || age >= 0.62);
      // Move while the previous frame is fading. A change of mind
      // starts at the actual angle. Expose only at a seated setting.
      const target = angles[change ? requested : station] ?? 0;
      if (to !== target) {
        from = angle;
        to = target;
        drive = 0;
      }
      drive += step;
      angle = drive >= 0.215 ? to : from + stroke(drive, to - from, 0.215, 0.062);
      const setting = exposures[station];
      const next = setting && age >= setting.period - 0.48;
      const fade = change || !awake || next;
      const rise = station < 0 ? 2.1 : 0.28;
      light = T.MathUtils.clamp(light + step * (fade ? -1 / (change ? 0.225 : 0.47) : 1 / rise), 0, 1);
      if (light === 0 && (change || next) && angle === (angles[requested] ?? 0)) {
        station = requested;
        age = 0;
        if (station >= 0) id++;
      }
    }
    const occupation = exposures[station]?.occupation ?? 0;
    return {
      id: station < 0 ? -1 : id,
      occupation,
      angle,
      station,
      light: T.MathUtils.smoothstep(light, 0, 1),
      release: inside && station === tracks.length - 1,
      pump: awake ? 1 : 0,
    };
  };
}

// Replay occupied frames, preserving the conditional multiplicities of
// the source. Avoid searching thousands of empty cells at very low gain
// by sampling the geometric waiting time to the next occupied mode.
export function singleShot(occupation: number, random: () => number, emit: ReturnType<typeof pairSource>) {
  const points: Pair[] = [];
  if (occupation <= 0) return points;
  const skip = -Math.log1p(occupation);
  const gap = () => Math.floor(Math.log1p(-random()) / skip);
  const none = Math.exp(skip * cells);
  let index = Math.floor(Math.log1p(-random() * (1 - none)) / skip);
  for (; index < cells; index += 1 + gap()) {
    const pair = emit(occupation);
    // Conditioned on occupation, the geometric law starts at one.
    pair.count++;
    points.push(pair);
  }
  return points;
}

export function acquire(table: ReturnType<typeof modes>, id: number, occupation: number) {
  if (occupation <= 0) return [];
  // A repeatable acquisition for each pulse, independent of display rate.
  let state = (id + 1) * 184439;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const emit = pairSource(table, random);
  // The last sequence replays only gates with one resolved pair.
  // Reject whole frames, never remove individual detections.
  let events;
  do {
    events = singleShot(occupation, random, emit);
  } while (occupation < 0.0001 && (events.length !== 1 || events[0]!.count !== 1));
  return events;
}

const pointVertex = `
attribute vec2 at;
attribute vec3 energy;
varying vec3 rgb;
varying vec2 local;
void main(){
  rgb=energy; local=position.xy;
  gl_Position=vec4((at+position.xy*${sigma})/${imageRadius},0.,1.);
}`;
const pointFragment = `
varying vec3 rgb;
varying vec2 local;
void main(){gl_FragColor=vec4(rgb*exp(-.5*dot(local,local)),1.);}
`;

function atlas() {
  const target = new T.WebGLRenderTarget(1024, 1024, {
    depthBuffer: false,
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  // Sum signed tristimulus contributions at each site, then fit that
  // site into the display gamut. Only the emitted image is filtered
  // for optical blur and reflections from the stone.
  const incident = new T.WebGLRenderTarget(1024, 1024, { depthBuffer: false, type: T.HalfFloatType });
  const resolve = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { incident: { value: incident.texture } },
      depthWrite: false,
      depthTest: false,
      vertexShader: `void main(){gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    uniform sampler2D incident;
    void main(){
      vec3 e=texelFetch(incident,ivec2(gl_FragCoord.xy),0).rgb;
      float y=max(dot(e,vec3(.2126,.7152,.0722)),.00001);
      float low=min(0.,min(e.r,min(e.g,e.b)));
      vec3 mapped=mix(e,vec3(y),-low/(y-low));
      gl_FragColor=vec4(mapped/(1.+.034*max(mapped.r,max(mapped.g,mapped.b))),1.);
    }`,
    }),
  );
  resolve.frustumCulled = false;
  const table = modes();
  const bins = 384;
  const radial = new Float32Array(bins * 4);
  meanImage(table, bins).forEach((value, i) => value.toArray(radial, 4 * i));
  const spectrum = new T.DataTexture(radial, bins, 1, T.RGBAFormat, T.FloatType);
  spectrum.needsUpdate = true;
  const average = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { spectrum: { value: spectrum } },
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 local;
    void main(){local=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `uniform highp sampler2D spectrum;
    varying vec2 local;
    void main(){
      float r=clamp(length(local)*${bins}.-.5,0.,${bins - 1}.);
      int i=min(${bins - 2},int(r));
      vec3 signal=mix(texelFetch(spectrum,ivec2(i,0),0).rgb,texelFetch(spectrum,ivec2(i+1,0),0).rgb,r-float(i));
      gl_FragColor=vec4(signal,1.);
    }`,
    }),
  );
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 3, 0]);
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-4, -4, 0, 4, -4, 0, 4, 4, 0, -4, 4, 0], 3),
  );
  const at = new T.InstancedBufferAttribute(new Float32Array(4 * cells), 2);
  const energy = new T.InstancedBufferAttribute(new Float32Array(6 * cells), 3);
  geometry.setAttribute('at', at.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('energy', energy.setUsage(T.DynamicDrawUsage));
  const image = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
    }),
  );
  const camera = new T.OrthographicCamera();
  image.frustumCulled = average.frustumCulled = false;
  let last = -2;
  function paint(renderer: T.WebGLRenderer, id: number, occupation: number) {
    if (last === id) return;
    last = id;
    renderer.setRenderTarget(incident);
    if (id === -1) renderer.render(average, camera);
    else drawShot(renderer, id, occupation);
    renderer.setRenderTarget(target);
    renderer.render(resolve, camera);
  }
  function drawShot(renderer: T.WebGLRenderer, id: number, occupation: number) {
    const events = acquire(table, id, occupation);
    let i = 0;
    for (const pair of events)
      for (const p of [pair.a, pair.b]) {
        // An independent, monochrome detector readout for the infrared
        // partner is enabled only in the last, sparse exposures.
        if (p === pair.b && occupation >= 0.001) continue;
        const rgb = p === pair.a ? colour(p.lambda) : new T.Vector3(0.44, 0.46, 0.54);
        // Increase the gain of the readout as the pump weakens. Cap it
        // before the one-pair limit to keep isolated spots in gamut.
        const gain = Math.min(90, imageRadius ** 2 / (2 * sigma * sigma * cells * occupation)) * pair.count;
        at.setXY(i, p.x, p.y);
        energy.setXYZ(i, rgb.x * gain, rgb.y * gain, rgb.z * gain);
        i++;
      }
    at.needsUpdate = energy.needsUpdate = true;
    geometry.instanceCount = i;
    renderer.render(image, camera);
  }
  return {
    paint,
    texture: target.texture,
    invalidate() {
      last = -2;
    },
  };
}

export function coincidences() {
  const frames = atlas();
  const local = {
    exposureMap: { value: frames.texture },
    aperturePower: { value: 0 },
    pumpPower: { value: 0 },
    gainSetting: { value: 1 },
    rotorAngle: { value: 0 },
  };
  const tick = exposureClock();
  let frame = tick(0, 0, 0);
  function advance(dt: number, x: number, z: number) {
    frame = tick(dt, x, z);
    local.aperturePower.value = frame.light;
    local.pumpPower.value = T.MathUtils.damp(local.pumpPower.value, frame.pump, 4, dt);
    local.rotorAngle.value = frame.angle;
    local.gainSetting.value = splitPump(frame.angle).forward;
    return frame.release;
  }
  function prepare(renderer: T.WebGLRenderer) {
    frames.paint(renderer, frame.id, frame.occupation);
  }
  return { local, advance, prepare, invalidate: frames.invalidate };
}
