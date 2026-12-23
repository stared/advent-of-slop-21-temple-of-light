import { extinction } from './transport.ts';
import * as T from 'three';
import { detector, mask, pairSource, elevation } from './pairs.ts';

// Two phosphor spots are driven by one coincidence. The infrared paths
// themselves contribute no radiance to the view.
const slots = 16384;
const vertex =
  extinction +
  `
attribute vec3 event;
uniform float time,pixelHeight;
varying vec2 local;
varying float age,brightness;
void main(){
  age=time-event.z;
  if(age<0.||age>10.){
    gl_Position=vec4(0.,0.,2.,1.);return;
  }

  vec3 vertical=vec3(0.,${Math.cos(elevation)},${Math.sin(elevation)});
  vec3 hit=vec3(event.x,${detector.height},${detector.z}+.006)+vertical*event.y;
  float distanceToScreen=length(cameraPosition-hit);
  float minSize=1.6*distanceToScreen/max(pixelHeight,1.);
  float width=max(.023,minSize);
  local=position.xy;
  hit+=width*(vec3(position.x,0.,0.)+vertical*position.y);
  brightness=pow(.023/width,1.3)*clearPath(distanceToScreen);
  gl_Position=projectionMatrix*viewMatrix*vec4(hit,1.);
}`;
const fragment = `
varying vec2 local;
varying float age,brightness;
void main(){
  float d2=dot(local,local);
  float hot=exp(-age*5.4);
  float cool=exp(-age*.59);
  vec3 tint=vec3(.39,.50,1.)*cool+vec3(1.,.86,.75)*hot;
  float point=exp(-1.90*d2)+.052*exp(-.13*d2);
  gl_FragColor=vec4(tint*(cool*.68+hot*4.8)*brightness*point,1.);
}`;
export function coincidences(uniforms: Record<string, T.IUniform>, person: T.Group) {
  const prepare = mask(person);
  const events = new Float32Array(slots * 2 * 3);
  const buffer = new T.InstancedBufferAttribute(events, 3);
  buffer.setUsage(T.DynamicDrawUsage);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute('position', new T.Float32BufferAttribute([-6, -6, 0, 6, -6, 0, -6, 6, 0, 6, 6, 0], 3));
  geo.setAttribute('event', buffer);
  const time = { value: 0 };
  const mat = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...uniforms, time },
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
  });
  const image = new T.Mesh(geo, mat);
  image.frustumCulled = false;
  image.renderOrder = 10;
  // Capture the same live events orthographically for their return in
  // the relay glass. A minified view averages many phosphor sites.
  const r = detector.radius;
  const screen = new T.WebGLRenderTarget(1024, 1024, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const axial = new T.OrthographicCamera(-r, r, r, -r, 0.1, 24);
  axial.position.set(0, detector.launch, detector.sourceZ);
  axial.lookAt(0, detector.height, detector.z);
  function capture(renderer: T.WebGLRenderer) {
    const pixelHeight = mat.uniforms.pixelHeight!;
    const before = pixelHeight.value;
    pixelHeight.value = 1e5;
    renderer.setRenderTarget(screen);
    renderer.render(image, axial);
    pixelHeight.value = before;
  }
  const emit = pairSource();
  let total = 0,
    energy = 0,
    waiting = -Math.log(1 - Math.random());
  geo.instanceCount = 0;
  function count(dt: number) {
    time.value += dt;
    const t = time.value;
    const phase = t % 52;
    const gain = T.MathUtils.smootherstep(phase, 2.4, 13.8) * (1 - T.MathUtils.smootherstep(phase, 42, 50));
    const rate = 4.2 + 1850 * gain;
    waiting -= dt * rate;
    const accepts = prepare();
    let writes = 0;
    while (waiting <= 0) {
      const timestamp = t + waiting / rate;
      waiting += -Math.log(1 - Math.random());
      const point = emit();
      if (!accepts(point.x, point.y)) continue;
      const x = Math.round(point.x / detector.pitch) * detector.pitch;
      const y = Math.round(point.y / detector.pitch) * detector.pitch;
      const slot = (total % slots) * 2;
      buffer.setXYZ(slot, x, y, timestamp);
      buffer.setXYZ(slot + 1, -x, -y, timestamp);
      total++;
      writes++;
    }
    energy = energy * Math.exp(-dt / 1.45) + writes / 2680;
    if (writes > 0) {
      buffer.needsUpdate = true;
      geo.instanceCount = Math.min(total, slots) * 2;
    }
    return energy;
  }
  return { image, count, capture, screen: screen.texture };
}
