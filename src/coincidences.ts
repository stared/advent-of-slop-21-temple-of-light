import * as T from 'three';
import { type Pair, siteSigma as sigma, colour, imageRadius, meanImage, modes, pairSource } from './pairs.ts';
import { instancedVisitor } from './sun.ts';
import { crosses, thresholds, gateTravel } from './route.ts';
import { court } from './courtPlan.ts';

// The source and camera are enclosed. A visible laser projector replays
// the far field on stone. The audience can block the replay locally.
// The first exposure averages many pulses. The next ones show a single
// pulse each, reducing gain until separate coincidences can be resolved.
export const cells = 8192;
const steps = [
  // Seconds held per frame, number of frames, mean pairs per mode.
  [1.36, 5, 1.8],
  [1.56, 4, 0.19],
  [1.85, 3, 0.023],
  [2.16, 3, 0.0032],
  [2.43, 3, 0.00052],
  [3.12, 8, 0.000049],
] as const;
const exposure = 9;
// After the last pair fades, let the return gate complete its travel
// before the next projection begins. Its tread works at any time.
const rest = 0.68;
const pause = gateTravel + 2 * rest;
export const duration = steps.reduce((t, [period, n]) => t + period * n, exposure + pause);
export function frameAt(elapsed: number) {
  const cycle = Math.floor(elapsed / duration);
  let t = elapsed - cycle * duration;
  const smooth = T.MathUtils.smoothstep;
  const still = { id: -1, occupation: 0, light: 0, release: false };
  if (t < exposure) return { ...still, light: smooth(t, 0, 2.4) * (1 - smooth(t, exposure - 1.6, exposure)) };
  t -= exposure;
  let id = cycle * 100;
  for (const [period, n, occupation] of steps) {
    if (t < period * n) {
      const shot = Math.floor(t / period);
      const age = t / period - shot;
      return {
        id: id + shot,
        occupation,
        release: false,
        light: smooth(age, 0, 0.17) * (1 - smooth(age, 0.55, 0.994)),
      };
    }
    id += n;
    t -= period * n;
  }
  return { ...still, release: t >= rest };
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
  const target = new T.WebGLRenderTarget(768, 768, {
    depthBuffer: false,
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  // Sum signed tristimulus contributions at each site, then fit that
  // site into the projector gamut. Only the emitted image is filtered
  // for defocus, scattering in the air and reflections from the stone.
  const incident = new T.WebGLRenderTarget(768, 768, { depthBuffer: false, type: T.HalfFloatType });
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
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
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
        // Increase the gain of the replay as the pump weakens. Cap it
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

// Perspective depth from the pupil, in metres above the receiving plane.
// A footprint in the air is in shadow only below the blocking object.
// Sample the exit pupil on a spiral. Each view shares the same focal
// plane. A foot on the floor therefore has no geometric penumbra.
export const pupilOffsets = Array.from({ length: 16 }, (_, i) => {
  const angle = i * 2.399963,
    r = 0.3 * Math.sqrt((i + 0.5) / 16);
  return new T.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
});
function projectorShadow(person: T.Group) {
  const depth = new T.DepthTexture(3072, 3072);
  depth.minFilter = depth.magFilter = T.LinearFilter;
  depth.compareFunction = T.LessEqualCompare;
  const target = new T.WebGLRenderTarget(3072, 3072, { depthTexture: depth, format: T.RedFormat });
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    colorWrite: false,
    uniforms: { offsets: { value: pupilOffsets } },
    vertexShader: `
    uniform vec2 offsets[16];
    varying vec2 tileUV;
    void main(){
      vec3 p=(modelMatrix*vec4(position,1.)).xyz-vec3(${court.x}.,${court.bed},${court.z}.);
      float w=1.-p.y/${court.height};
      vec2 tile=vec2(gl_InstanceID%4,gl_InstanceID/4);
      tileUV=(p.xz-offsets[gl_InstanceID]*(1.-w))/(${imageRadius}*w);
      gl_Position=vec4((tileUV+2.*tile-3.)*.25,.94-.48*p.y,1.)*w;
    }`,
    fragmentShader: `varying vec2 tileUV;
    void main(){
      if(any(greaterThan(abs(tileUV),vec2(1.)))) discard;
      gl_FragColor=vec4(0.);
    }`,
  });
  const update = instancedVisitor(person, material, 16, target);
  return { depth, update };
}

export function exposureClock() {
  let elapsed = -1,
    entered = false,
    withdrawal = 0;
  return (dt: number, x: number, z: number) => {
    // The turn mirror still shows the court from the first hall.
    // Finish the current reel there, then park in the dark interval.
    const ending = x < 15 && entered && elapsed % duration >= duration - pause;
    // Backing out of either passage before committing to the visit
    // releases the projector tread. Let the shutter close continuously.
    const backingOut = z < -16 || (!entered && x < 15);
    withdrawal = T.MathUtils.clamp(withdrawal + (backingOut && elapsed >= 0 ? dt : -dt), 0, 1);
    if (ending || withdrawal >= 1) {
      elapsed = -1;
      entered = false;
      withdrawal = 0;
    }
    if (elapsed < 0) {
      if (!crosses(x, z, thresholds.counter) && !crosses(x, z, thresholds.return) && !(x > 20 && z > -8))
        return frameAt(0);
      elapsed = 0;
    }
    entered ||= z > -7.5;
    elapsed = entered ? elapsed + dt : Math.min(2.4, elapsed + dt);
    const frame = frameAt(elapsed);
    frame.light *= 1 - T.MathUtils.smoothstep(withdrawal, 0, 1);
    return frame;
  };
}

export function coincidences(person: T.Group) {
  const shadow = projectorShadow(person);
  const frames = atlas();
  const local = {
    exposureMap: { value: frames.texture },
    shade: { value: shadow.depth },
    offsets: { value: pupilOffsets },
    aperturePower: { value: 0 },
    hasShadow: { value: false },
  };
  let ready = false;
  const tick = exposureClock();
  let frame = frameAt(0);
  function advance(dt: number, x: number, z: number) {
    frame = tick(dt, x, z);
    local.aperturePower.value = frame.light;
    return frame.release && x > 20 && z > -8;
  }
  function prepare(renderer: T.WebGLRenderer) {
    frames.paint(renderer, frame.id, frame.occupation);
    const { x, z } = person.position;
    local.hasShadow.value = Math.hypot(x - court.x, z - court.z) < imageRadius + 1;
    // A shadow sampler must already have depth storage on the first draw.
    if (!ready || local.hasShadow.value) {
      shadow.update(renderer);
      ready = true;
    }
  }
  function invalidate() {
    frames.invalidate();
    ready = false;
  }
  return { local, advance, prepare, invalidate };
}
