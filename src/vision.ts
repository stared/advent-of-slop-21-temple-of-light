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
uniform sampler2D hdr,airImage;
uniform bool throughAir;
vec3 radiance(vec2 uv,float mip,float occlusion){
  vec3 c=textureLod(hdr,uv,mip).rgb;
  float brightest=max(c.r,max(c.g,c.b));
  c*=1.-occlusion*.92*(1.-smoothstep(.043,.39,brightest));
  if(!throughAir)return c;
  vec4 air=textureLod(airImage,uv,max(0.,mip-1.));
  return c*air.a+air.rgb;
}
`;
const metering =
  layers +
  `
uniform sampler2D previous;
uniform float elapsed, adaptation;
void main(){
  float weight=0., total=0.;
  float mip=max(0.,log2(float(textureSize(hdr,0).y)/9.)-.35);
  for(int i=0;i<9;i++){
    for(int j=0;j<13;j++){
      vec2 uv=vec2((float(j)+.5)/13.,(float(i)+.5)/9.);
      vec3 colour=radiance(uv,mip,0.);
      float y=dot(colour,vec3(.2126,.7152,.0722));
      float w=exp(-3.2*dot(uv-.5,uv-.5));
      total+=w*log2(.00045+min(y,5.));
      weight+=w;
    }
  }
  float before=texture2D(previous,vec2(.5)).r;
  float goal=clamp((log2(.016)-total/weight)*.57,-.27,1.52)*adaptation;
  float rate=goal>before?.44:1.75;
  gl_FragColor=vec4(mix(before,goal,1.-exp(-rate*elapsed)),0.,0.,1.);
}`;

const display =
  contact +
  layers +
  `
varying vec2 coord;
uniform sampler2D meter;
vec3 spread(float mip){
  vec2 stepSize=exp2(mip)*.71/vec2(textureSize(hdr,0));
  vec2 a=vec2(.92388,.38268)*stepSize;
  vec2 b=vec2(-.38268,.92388)*stepSize;
  return (radiance(coord+a,mip,0.) + radiance(coord-a,mip,0.)
        + radiance(coord+b,mip,0.) + radiance(coord-b,mip,0.))*.25;
}
void main(){
  vec3 c=radiance(coord,0.,ambientOcclusion(coord));
  vec3 glow=spread(2.5)*.064+spread(4.5)*.079+spread(6.6)*.063;
  float ev=texture2D(meter,vec2(.5)).r;
  float vignette=.927-.96*dot(coord-.5,coord-.5);
  c=max(vec3(0.),(c+glow)*exp2(ev)*vignette);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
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
  const uniforms = {
    hdr: { value: frame.texture },
    airImage: { value: null as T.Texture | null },
    throughAir: { value: false },
    cameraDepth: { value: frame.depthTexture },
    surroundings: { value: local.texture },
    clipping: { value: new T.Vector2(camera.near, camera.far) },
    tangentOfHalfView: { value: new T.Vector2() },
    previous: { value: previous.texture },
    elapsed: { value: 0 },
    adaptation: { value: 0 },
    meter: { value: next.texture },
  };
  const horizon = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: horizons }),
  );
  const measure = new T.Mesh(
    scene,
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: metering }),
  );
  const post = new T.Mesh(scene, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: display }));
  return (dt: number, adaptation: number, air: T.Texture | null) => {
    uniforms.airImage.value = air;
    uniforms.throughAir.value = !!air;
    uniforms.previous.value = previous.texture;
    uniforms.meter.value = next.texture;
    uniforms.elapsed.value = dt;
    uniforms.adaptation.value = adaptation;
    const projection = camera.projectionMatrix.elements;
    uniforms.tangentOfHalfView.value.set(1 / projection[0]!, 1 / projection[5]!);
    local.setSize(Math.ceil(frame.width / 2), Math.ceil(frame.height / 2));
    renderer.setRenderTarget(local);
    renderer.render(horizon, flat);
    renderer.setRenderTarget(next);
    renderer.render(measure, flat);
    renderer.setRenderTarget(null);
    renderer.render(post, flat);
    const swap = next;
    next = previous;
    previous = swap;
  };
}
