import * as T from 'three';

// Metres in a plane normal to the gallery axis. A single scanner supplies
// the volume, the water and the transmitted drawing on the rear absorber.
export const lens = new T.Vector3(0, 4.8, -26.85);
export const sheet = new T.Vector3(0, 7.15, -41);
export const throwDistance = lens.z - sheet.z;
export const absorber = -48.92;
export const head = 12.35;
export const speed = 1.6;
export const gravity = 9.81;
export const flight = (height: number) =>
  (Math.sqrt(speed * speed + 2 * gravity * (head - height)) - speed) / gravity;
// Travelling release envelope at the header, evaluated again where the
// falling water hits the pool. The shader uses the same birth-time clock.
export function rainFlux(x: number, birth: number) {
  const gap = T.MathUtils.smoothstep(Math.cos(0.73 * birth) * Math.cos(1.37 * birth + 0.5), 0.72, 0.99);
  const slant = x + 0.25 * Math.sin(x * 0.93 + 1.3 * birth);
  const veil = T.MathUtils.smoothstep(
    Math.cos(1.73 * slant + 1.54 * birth) + 0.28 * Math.sin(5 * slant - birth),
    -0.4,
    0.74,
  );
  return T.MathUtils.smoothstep(birth, 0, 1.3) * (1 - gap * 0.88 * veil) * (0.84 + 0.16 * veil);
}
// Passing the second tread requests projection. Even at running speed
// it waits for the full release envelope to reach the collector.
export function rainSequence() {
  let flow = 0,
    time = 0,
    requested = false;
  return (dt: number, inPassage: boolean, onTread: boolean, restart = false) => {
    if (flow > 0 || inPassage) flow += dt;
    requested ||= onTread;
    if (restart) time = 0;
    if (requested) time += Math.min(dt, Math.max(0, flow - flight(0) - 1.3));
    return { flow, time };
  };
}

export const scanExtent = 4.2;
export const farScale = (lens.z - absorber) / throwDistance;

export function pointOnRay(point: T.Vector2, z: number) {
  const scale = (lens.z - z) / throwDistance;
  return new T.Vector3(point.x * scale, lens.y + scale * (sheet.y - lens.y + point.y), z);
}

// One continuous path along a sixfold ice crystal. Round each corner
// with a periodic quadratic spline so that a turn requires no velocity
// discontinuity in the scanning mirrors.
const branch = [
  [1, 0],
  [0.96, 0.034],
  [0.76, 0.036],
  [0.872, 0.224],
  [0.814, 0.258],
  [0.67, 0.042],
  [0.49, 0.045],
  [0.654, 0.304],
  [0.586, 0.34],
  [0.386, 0.052],
  [0.302, 0.067],
  [0.285, 0.128],
] as const;
const outline: T.Vector2[] = [];
for (let i = 0; i < 6; i++) {
  const origin = new T.Vector2();
  const turn = (i * Math.PI) / 3;
  for (const [x, y] of branch) outline.push(new T.Vector2(x, y).rotateAround(origin, turn));
  for (let j = branch.length - 1; j > 0; j--) {
    const [x, y] = branch[j]!;
    outline.push(new T.Vector2(x, -y).rotateAround(origin, turn + Math.PI / 3));
  }
}
function ice(angle: number, out: T.Vector2) {
  const u = (angle / (2 * Math.PI) + 1) * outline.length;
  const i = Math.round(u),
    f = u - i + 0.5;
  const a = outline[(i - 1) % outline.length]!,
    b = outline[i % outline.length]!,
    c = outline[(i + 1) % outline.length]!;
  return out
    .copy(b)
    .multiplyScalar(0.5 + f * (1 - f))
    .addScaledVector(a, 0.5 * (1 - f) ** 2)
    .addScaledVector(c, 0.5 * f * f);
}

// Harmonic drives of the two scanning mirrors, combined in the image plane.
// The round trace opens into a sixfold figure as the counter-rotating drive
// comes in. The common phase makes the entire trace close once per scan.
export function orbit(t: number) {
  const grow = T.MathUtils.smoothstep(t, 0, 9);
  const a = T.MathUtils.smootherstep(t, 8, 18);
  const cycle = 0.5 - 0.5 * Math.cos((Math.max(0, t - 18) * 2 * Math.PI) / 44);
  const stage = (t + 2) % 52;
  const crystal = T.MathUtils.smootherstep(stage, 12.5, 17.5) * (1 - T.MathUtils.smootherstep(stage, 24, 30));
  const backward = a * (0.317 + 0.216 * cycle);
  const fine = a * (0.089 + 0.034 * Math.cos(t * 0.32));
  const radius = 0.064 + 3.625 * grow;
  const spin = 0.135 * Math.sin(t * 0.16) + 0.036 * t;
  const rotation = Math.cos(spin),
    sine = Math.sin(spin);
  const phase = 1.1 * Math.sin(t * 0.38);
  const reach = T.MathUtils.smoothstep(t, 0, 4.8);
  return (fraction: number, out: T.Vector2) => {
    const turn = Math.PI * 2 * fraction * reach + t * 0.24;
    const x =
      (1 - backward - fine) * Math.cos(turn) +
      backward * Math.cos(5 * turn) +
      fine * Math.cos(13 * turn + phase);
    const y =
      (1 - backward - fine) * Math.sin(turn) -
      backward * Math.sin(5 * turn) +
      fine * Math.sin(13 * turn + phase);
    if (crystal > 0) ice(turn, out);
    else out.set(0, 0);
    const u = x * (1 - crystal) + crystal * out.x;
    const v = y * (1 - crystal) + crystal * out.y;
    return out.set(radius * (rotation * u - sine * v), radius * (sine * u + rotation * v));
  };
}

export function scanner(optics: string, uniforms: Record<string, T.IUniform>) {
  const screen = new T.WebGLRenderTarget(1024, 1024, {
    type: T.HalfFloatType,
    format: T.RGFormat,
    depthBuffer: false,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  const samples = 960;
  const points = new T.BufferAttribute(new Float32Array((samples + 1) * 6), 3);
  const tangent = new T.BufferAttribute(new Float32Array((samples + 1) * 4), 2);
  points.setUsage(T.DynamicDrawUsage);
  tangent.setUsage(T.DynamicDrawUsage);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', points);
  geometry.setAttribute('tangent2', tangent);
  const triangles = [];
  for (let i = 0; i < samples; i++) {
    const j = i * 2;
    triangles.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  geometry.setIndex(triangles);
  const plot = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: T.DoubleSide,
      vertexShader: `
    attribute vec2 tangent2;
    varying float offset;
    void main(){
      offset=position.z*2.-1.;
      vec2 normal=vec2(-tangent2.y,tangent2.x);
      gl_Position=vec4((position.xy+normal*offset*.135)/${scanExtent.toFixed(2)},0.,1.);
    }`,
      uniforms,
      fragmentShader:
        optics +
        `
    varying float offset;
    void main(){
      float r2=offset*offset;
      float irradiance=exp(-29.*r2)+.066*exp(-3.8*r2);
      vec2 q=(gl_FragCoord.xy/1024.-.5)*${2 * scanExtent};
      gl_FragColor=vec4(irradiance,irradiance*(1.-passed(q)),0.,1.);
    }`,
    }),
  );
  plot.material.forceSinglePass = true;
  plot.frustumCulled = false;
  const view = new T.OrthographicCamera();
  const path = Array.from({ length: samples + 1 }, () => new T.Vector2());
  const direction = new T.Vector2();
  let length = 0;
  function paint(renderer: T.WebGLRenderer, t: number) {
    const trace = orbit(t);
    length = 0;
    for (let i = 0; i <= samples; i++) {
      trace(i / samples, path[i]!);
      if (i) length += path[i]!.distanceTo(path[i - 1]!);
    }
    for (let i = 0; i <= samples; i++) {
      const point = path[i]!;
      direction.subVectors(path[Math.min(i + 1, samples)]!, path[Math.max(0, i - 1)]!).normalize();
      for (let j = 0; j <= 1; j++) {
        points.setXYZ(2 * i + j, point.x, point.y, j);
        tangent.setXY(2 * i + j, direction.x, direction.y);
      }
    }
    points.needsUpdate = tangent.needsUpdate = true;
    renderer.setRenderTarget(screen);
    renderer.render(plot, view);
    // Keep the integrated power bounded as the length of the trace changes.
    const peak = T.MathUtils.smoothstep(t, 0, 1.9) * Math.min(1.3, 25 / Math.max(0.1, length));
    return { peak, power: (peak * length) / 25 };
  }
  return { geometry, paint, texture: screen.texture };
}
