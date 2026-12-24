import { contact, horizons } from './contact.ts';
import * as T from 'three';

const vertexShader = `
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;

// A photographic exposure model. Average the logarithm of radiance over
// a coarse image, giving the centre slightly more weight than the edges.
// Keep the slow state on the GPU so the CPU never waits for a readback.
// Ambient occlusion belongs to surfaces. Light scattered between the
// eye and the surface also contributes to adaptation and lens bloom.
const layers = `
uniform sampler2D hdr;
vec3 radiance(vec2 uv,float occlusion){
  vec3 c=textureLod(hdr,uv,0.).rgb;
  float brightest=max(c.r,max(c.g,c.b));
  c*=1.-occlusion*.92*(1.-smoothstep(.043,.39,brightest));
  return c;
}
`;
// Use the smooth field already integrated for glare. A hard box average
// would jump between meter cells when a small pupil crosses a cell edge.
const metering = `
uniform sampler2D previous,mediumGlow;
uniform float elapsed, adaptation, scaleEV, latitude, court;
void main(){
  float weight=0., total=0.,dark=0.,peak=0.;
  for(int i=0;i<17;i++){
    for(int j=0;j<25;j++){
      vec2 uv=vec2((float(j)+.5)/25.,(float(i)+.5)/17.);
      vec3 colour=texture2D(mediumGlow,uv).rgb;
      float y=dot(colour,vec3(.2126,.7152,.0722));
      float w=exp(-3.2*dot(uv-.5,uv-.5));
      total+=w*log2(.00045+min(y,5.));
      dark+=w*log2(.00000002+y*exp2(-scaleEV));
      peak=max(peak,y*exp2(-scaleEV));
      weight+=w;
    }
  }
  float before=texture2D(previous,vec2(.5)).r;
  float goal=clamp((log2(.016)-total/weight)*.57,-.27,1.52)*adaptation;
  // Use one physical exposure across both ends of a light trap.
  // Limit the influence of a bright door with a soft highlight shoulder.
  float surround=log2(.009)-dark/weight;
  float bright=log2(.48/max(peak,1.e-7));
  float target=min(surround,mix(surround,bright,.94));
  goal=mix(goal,clamp(target,-.27,20.),latitude);
  // In the detector court a few bright sites occupy a tiny solid
  // angle. Meter the dim surroundings over seconds, not per pulse.
  float vault=clamp(.94*(log2(.016)-dark/weight),0.,6.55);
  goal=mix(goal,max(goal,vault),court);
  float opening=mix(.44,1.56,latitude)+court*.18;
  float closing=mix(1.75,4.2,latitude);
  float rate=goal>before?opening:closing;
  float ev=mix(before,goal,1.-exp(-rate*elapsed));
  gl_FragColor=vec4(min(ev,goal+2.35),0.,0.,1.);
}`;

// A small, intense pupil can dominate the whole image. Sparse taps on
// coarse scene mip levels turn its halo into a grid of bright squares.
// Filter before decimating again so the three scales share the same centre.
// Each pair combines two consecutive Gaussian taps by linear interpolation.
const reduce =
  layers +
  `
varying vec2 coord;
uniform vec2 quarterStep;
void main(){
  vec2 a=quarterStep, b=vec2(-a.x,a.y);
  vec3 c=radiance(coord+a,0.)+radiance(coord-a,0.)
        +radiance(coord+b,0.)+radiance(coord-b,0.);
  gl_FragColor=vec4(c*.25,1.);
}`;
// Pair adjacent samples using linear interpolation. The separable
// kernel is a circular Gaussian, including the low-intensity skirt
// that remains visible when looking towards a bright exit pupil.
function radialKernel(sigma: number) {
  const g = (i: number) => Math.exp(-0.5 * (i / sigma) ** 2);
  const sum = 1 + 2 * Array.from({ length: 6 }, (_, i) => g(i + 1)).reduce((a, b) => a + b);
  return [
    `vec3 c=texture2D(image,coord).rgb*${1 / sum};`,
    ...[1, 3, 5].map((i) => {
      const f = g(i) + g(i + 1);
      const offset = i + g(i + 1) / f;
      return `c+=(texture2D(image,coord+stride*${offset}).rgb+texture2D(image,coord-stride*${offset}).rgb)*${f / sum};`;
    }),
  ].join('\n');
}
const diffuse = `
varying vec2 coord;
uniform sampler2D image;
uniform vec2 stride;
void main(){
  ${radialKernel(1.34)}
  gl_FragColor=vec4(c,1.);
}`;

const display =
  contact +
  layers +
  `
varying vec2 coord;
uniform sampler2D meter;
uniform float scaleEV;
uniform sampler2D narrow, mediumGlow, broad;
// Smooth reconstruction at the two coarsest scales. Bicubic B-spline
// weights factor into four filtered texture reads.
vec3 skirt(sampler2D image,vec2 uv){
  vec2 size=vec2(textureSize(image,0));
  vec2 p=uv*size-.5;
  vec2 f=fract(p),inv=1.-f;
  vec2 a=inv*inv*inv/6.;
  vec2 b=(4.-6.*f*f+3.*f*f*f)/6.;
  vec2 c=(4.-6.*inv*inv+3.*inv*inv*inv)/6.;
  vec2 d=f*f*f/6.;
  vec2 t=a+b;
  vec2 lo=(floor(p)-.5+b/t)/size;
  vec2 hi=(floor(p)+1.5+d/(c+d))/size;
  return mix(mix(texture2D(image,hi).rgb,texture2D(image,vec2(lo.x,hi.y)).rgb,t.x),
    mix(texture2D(image,vec2(hi.x,lo.y)).rgb,texture2D(image,lo).rgb,t.x),t.y);
}
void main(){
  vec3 c=radiance(coord,ambientOcclusion(coord));
  vec3 glow=texture2D(narrow,coord).rgb*.064+skirt(mediumGlow,coord)*.079
           +skirt(broad,coord)*.063;
  float ev=texture2D(meter,vec2(.5)).r-scaleEV;
  float vignette=.927-.96*dot(coord-.5,coord-.5);
  c=max(vec3(0.),(c+glow)*exp2(ev)*vignette);
  // Independently compressing each channel can turn a brilliant red
  // pupil yellow as even the small green component reaches the shoulder.
  // Limit exposure in common for saturated spectra. Reserve a neutral
  // highlight for the centre of a source many stops beyond display white.
  float peak=max(.00001,max(c.r,max(c.g,c.b)));
  float chroma=1.-min(c.r,min(c.g,c.b))/peak;
  float weight=smoothstep(.72,.99,chroma);
  float glare=.55*weight*smoothstep(1.,9.,log2(peak));
  c*=mix(1.,inversesqrt(1.+.16*peak*peak),weight);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  c=mix(c,vec3(1.),glare);
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(pow(c,vec3(.4545))+(grain-.5)*.013,1.);
}`;

export function vision(renderer: T.WebGLRenderer, frame: T.WebGLRenderTarget, camera: T.PerspectiveCamera) {
  const local = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: T.HalfFloatType,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  const meter = () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type: T.HalfFloatType });
  let previous = meter(),
    next = meter();
  renderer.setRenderTarget(previous);
  renderer.clear();
  renderer.setRenderTarget(null);
  const scene = new T.PlaneGeometry(2, 2);
  const flat = new T.OrthographicCamera();
  const levels = [4, 16, 64].map((scale) => ({
    scale,
    source: meter(),
    horizontal: meter(),
    halo: meter(),
  }));
  const uniforms = {
    narrow: { value: levels[0]!.halo.texture },
    mediumGlow: { value: levels[1]!.halo.texture },
    broad: { value: levels[2]!.halo.texture },
    hdr: { value: frame.texture },
    cameraDepth: { value: frame.depthTexture },
    surroundings: { value: local.texture },
    clipping: { value: new T.Vector2(camera.near, camera.far) },
    tangentOfHalfView: { value: new T.Vector2() },
    previous: { value: previous.texture },
    elapsed: { value: 0 },
    adaptation: { value: 0 },
    latitude: { value: 0 },
    scaleEV: { value: 0 },
    court: { value: 0 },
    meter: { value: next.texture },
  };
  const reduction = {
    hdr: { value: frame.texture },
    quarterStep: { value: new T.Vector2() },
  };
  const filter = { image: { value: frame.texture }, stride: { value: new T.Vector2() } };
  const smaller = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms: reduction, vertexShader, fragmentShader: reduce }),
  );
  const blur = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms: filter, vertexShader, fragmentShader: diffuse }),
  );
  const horizon = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: horizons }),
  );
  const measure = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: metering }),
  );
  const post = new T.Mesh(scene, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: display }));
  return (dt: number, adaptation: number, range: number, scale: number, court: number) => {
    uniforms.court.value = court;
    uniforms.latitude.value = range;
    uniforms.scaleEV.value = scale;
    uniforms.previous.value = previous.texture;
    uniforms.meter.value = next.texture;
    uniforms.elapsed.value = dt;
    uniforms.adaptation.value = adaptation;
    const projection = camera.projectionMatrix.elements;
    uniforms.tangentOfHalfView.value.set(1 / projection[0]!, 1 / projection[5]!);
    local.setSize(Math.ceil(frame.width / 2), Math.ceil(frame.height / 2));
    renderer.setRenderTarget(local);
    renderer.render(horizon, flat);
    let input = frame;
    for (const { scale, source, horizontal, halo } of levels) {
      const w = Math.ceil(frame.width / scale),
        h = Math.ceil(frame.height / scale);
      source.setSize(w, h);
      horizontal.setSize(w, h);
      halo.setSize(w, h);
      reduction.hdr.value = input.texture;
      reduction.quarterStep.value.set(0.25 / w, 0.25 / h);
      renderer.setRenderTarget(source);
      renderer.render(smaller, flat);
      filter.image.value = source.texture;
      filter.stride.value.set(1 / w, 0);
      renderer.setRenderTarget(horizontal);
      renderer.render(blur, flat);
      filter.image.value = horizontal.texture;
      filter.stride.value.set(0, 1 / h);
      renderer.setRenderTarget(halo);
      renderer.render(blur, flat);
      input = halo;
    }
    renderer.setRenderTarget(next);
    renderer.render(measure, flat);
    renderer.setRenderTarget(null);
    renderer.render(post, flat);
    const swap = next;
    next = previous;
    previous = swap;
  };
}
