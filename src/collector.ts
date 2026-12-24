import * as T from 'three';
import { impactField, trayDepth, cell } from './impact.ts';
import { waterOptics } from './basin.ts';
import { pickup } from './relay.ts';
import { arches, span } from './jet.ts';
import { channel } from './route.ts';
import { extinction } from './transport.ts';
import { goldLight } from './guides.ts';

// Scattered light at the mouths of the nine receiving bells returns
// from the outer lane of the trough. Follow it to the shallow lining
// and to the east wall. The other lane lies behind the raised header.
const size = 512;
const [cx, cz, w, d] = channel;
const bottom = span / 2 + 0.43,
  edge = cx + w - 0.08,
  depth = d - 0.08;
const geometry = `
const float lip=${edge}, baseX=${bottom};
const float halfRun=${depth};
vec2 liningUV(vec2 at){
  return vec2((at.y-(${cz - depth}))/(4.*halfRun),(at.x-baseX)/(lip-baseX));
}
vec2 stoneUV(vec2 zy){
  return vec2(.5+(zy.x+64.)/28.,zy.y*.1);
}
`;
export const collectorLight =
  geometry +
  `
uniform sampler2D returnedLight;
vec3 trayReturn(vec2 at){
  if(at.x<=baseX||at.x>=lip||abs(at.y+57.)>=halfRun)return vec3(0.);
  return textureLod(returnedLight,liningUV(at),.7).rgb;
}
vec3 wallReturn(vec3 at){
  if(abs(at.x-12.)>.002||abs(at.z+57.)>=7.||at.y>=10.)return vec3(0.);
  return textureLod(returnedLight,stoneUV(at.zy),1.2).rgb;
}
`;

const vertex =
  waterOptics +
  impactField +
  goldLight +
  geometry +
  extinction +
  `
varying vec3 entry,flux;
flat varying int wall;
void main(){
  int i=gl_InstanceID/2;
  wall=gl_InstanceID%2;
  if(jetState[i].w==0.){gl_Position=vec4(0.,0.,2.,1.);return;}
  vec3 from=vec3(${span / 2},.64,${arches[0]!.z}-.775*float(i));
  vec3 wave=disturbance(position.xz).xyz;
  entry=vec3(position.x,wave.y,position.z);
  vec3 up=vec3(wave.x,1.,wave.z);
  vec3 normal=normalize(up);
  vec3 v=entry-from;
  float r=length(v);
  vec3 incident=v/r;
  // The concrete plinth can intercept grazing rays under the bell.
  float y=from.y+v.y*(baseX-from.x)/v.x;
  float clear=smoothstep(.22,.26,y);
  float projected=max(0.,-dot(incident,up));
  float f=waterReflectance(-dot(incident,normal));
  flux=sodium*jetState[i].w*${0.076 * (1 - pickup)}*projected*clear*clearPath(r)/(r*r);
  vec2 hit;
  if(wall==1){
    vec3 outRay=reflect(incident,normal);
    float t=(12.-entry.x)/max(.01,outRay.x);
    vec3 point=entry+t*outRay;
    float rim=entry.y+(lip-entry.x)*outRay.y/max(.01,outRay.x);
    flux*=f*clearPath(t)*smoothstep(.15,.18,rim);
    hit=stoneUV(point.zy);
  }else{
    vec3 outRay=refract(incident,normal,etaWater);
    float t=-(${trayDepth}+entry.y)/outRay.y;
    flux*=(1.-f)*exp(-absorption*t);
    hit=liningUV((entry+t*outRay).xz);
  }
  gl_Position=vec4(2.*hit-1.,0.,1.);
}`;
const fragment = `
varying vec3 entry,flux;
flat varying int wall;
void main(){
  // Projected area of this pixel back on the horizontal water grid.
  vec2 a=dFdx(entry.xz),b=dFdy(entry.xz);
  float area=abs(a.x*b.y-a.y*b.x);
  if((gl_FragCoord.x>=${size}.)!=(wall==1))discard;
  float gain=area*${size * size}./(wall==1?140.:${(edge - bottom) * 2 * depth});
  gl_FragColor=vec4(flux*min(96.,gain),1.);
}`;

export function collector(uniforms: Record<string, T.IUniform>) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera();
  const target = new T.WebGLRenderTarget(size * 2, size, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const patch = new T.PlaneGeometry(
    edge - bottom,
    2 * depth,
    Math.ceil((edge - bottom) / cell),
    Math.ceil((2 * depth) / cell),
  )
    .rotateX(-Math.PI / 2)
    .translate((edge + bottom) * 0.5, 0, cz);
  const material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  const rays = new T.InstancedMesh(patch, material, 2 * arches.length);
  rays.frustumCulled = false;
  scene.add(rays);
  return {
    texture: target.texture,
    draw(renderer: T.WebGLRenderer) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
  };
}
