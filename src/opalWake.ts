import * as T from 'three';
import { waves, waterOptics } from './basin.ts';
import { opal } from './cistern.ts';
import { depth, frontBathX, frontWidth, bathZ, poolLength } from './wake.ts';

// Sample the actual luminous disc. Each point illuminates a mesh of the
// interface, then the reflected bundles land on the bed or on a wall.
// Integrate the difference from a second transport with identical rays
// over flat water. This control variate has the analytic still image as
// its zero, including when a small wave is just starting or dying out.
const count = 24;
const width = 320,
  height = 800;
const sizeX = frontWidth + 2 * depth,
  sizeZ = poolLength + 2 * depth;
const grid = `
const vec2 middleOfPool=vec2(-${frontBathX},${-bathZ});
const vec2 edgeOfPool=vec2(${frontWidth * 0.5},${poolLength * 0.5});
const vec2 targetSize=vec2(${sizeX},${sizeZ});
`;
export const opalWake =
  grid +
  `
uniform highp sampler2D redistributed;
vec3 perturbation(vec2 unfolded){
  if(!ripple)return vec3(0.);
  vec2 uv=.5+(unfolded-middleOfPool)/targetSize;
  return textureLod(redistributed,uv,.5).rgb;
}
`;

const vertex =
  waves +
  grid +
  `
uniform vec2 emitters[${count}];
uniform float waterHeight;
varying vec2 incidentSite;
varying vec4 transport;
flat varying float signOfFlux;
void main(){
  int i=gl_InstanceID%${count};
  bool moving=gl_InstanceID<${count};
  signOfFlux=moving?1.:-1.;
  vec2 source=emitters[i];
  incidentSite=position.xz;
  vec3 wave=moving?elevation(incidentSite):vec3(0.);
  vec3 n=normalize(vec3(wave.x,1.,wave.z));
  float rise=waterHeight+wave.y;
  vec3 delta=vec3(incidentSite-source,rise).xzy;
  float r=length(delta);
  vec3 dir=delta/r;
  float mu=dot(dir,n);
  vec3 down=reflect(dir,n);
  float bottom=rise/max(.00001,-down.y);
  vec2 side=bankDistances(incidentSite-middleOfPool,edgeOfPool,down.xz);
  float t=min(bottom,min(side.x,side.y));
  vec2 hit=incidentSite+t*down.xz;
  // Unfold vertically illuminated walls into the outer apron.
  float y=max(0.,rise+t*down.y);
  if(t<bottom){
    if(side.x<side.y)hit.x+=sign(down.x)*y;
    else hit.y+=sign(down.z)*y;
  }
  float k=dir.y*max(0.,mu)/(r*r*n.y);
  transport=vec4(mu,r+t,k,down.y);
  gl_Position=vec4(2.*(hit-middleOfPool)/targetSize,0.,1.);
}`;
const fragment =
  waterOptics +
  grid +
  `
varying vec2 incidentSite;
varying vec4 transport;
flat varying float signOfFlux;
void main(){
  vec2 a=dFdx(incidentSite),b=dFdy(incidentSite);
  float ratio=abs(a.x*b.y-a.y*b.x)*${(width * height) / (sizeX * sizeZ)};
  float fresnel=dot(fresnelComponents(transport.x,1./etaWater),vec2(.5));
  float flux=fresnel*transport.z*min(ratio,256.)*${opal.radius ** 2 / count};
  // Keep the signed, per-source accumulator away from the subnormal range.
  gl_FragColor=vec4(signOfFlux*1024.*flux*exp(-absorption*transport.y),0.);
}`;

export function waveTransfer(uniforms: Record<string, T.IUniform>) {
  const emitters = Array.from({ length: count }, (_, i) => {
    const r = opal.radius * Math.sqrt((i + 0.5) / count);
    const phi = i * Math.PI * (3 - Math.sqrt(5));
    return new T.Vector2(opal.x + r * Math.cos(phi), opal.z + r * Math.sin(phi));
  });
  const image = new T.WebGLRenderTarget(width, height, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, emitters: { value: emitters } },
    vertexShader: vertex,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  // For a flat bed the source-to-interface footprint is halfway to
  // each edge. Carry extra margin for ray deflections on the slopes.
  const mesh = new T.PlaneGeometry(frontWidth, poolLength, 160, 144).rotateX(-Math.PI / 2);
  mesh.translate(-frontBathX, 0, -bathZ);
  const patches = new T.InstancedMesh(mesh, material, 2 * count);
  patches.frustumCulled = false;
  const camera = new T.OrthographicCamera();
  return {
    texture: image.texture,
    draw(renderer: T.WebGLRenderer) {
      renderer.setRenderTarget(image);
      renderer.render(patches, camera);
    },
  };
}
