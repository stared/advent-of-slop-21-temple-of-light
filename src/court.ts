import * as T from 'three';
import { Mason } from './vault.ts';
import { court, well, tracks } from './courtPlan.ts';
import { coincidences } from './coincidences.ts';
import { imageRadius, colour, pump } from './pairs.ts';
import { finishes } from './finishes.ts';
import { vertexShader } from './light.ts';
import { extinction } from './transport.ts';

const dark = 0x323336,
  wall = 0xb9afa4,
  brass = 0xb88550;
const { x, z, height } = court;

// The instrument lies along the continuation of the grating aisle. Its
// 405 nm axis, crystal mount and baffled collector are below the walk.
export function structure(material: T.Material, glazing: T.Material = material) {
  const m = new Mason();
  const sides = 192;
  function ring(radius: number, r: number, y: number, colour: number) {
    m.add(new T.TorusGeometry(radius, r, 10, sides).rotateX(Math.PI / 2), x, y, z, colour, 1);
  }
  const { half, length, depth, axis } = well;
  const paving = 0x868179;
  for (const sign of [-1, 1]) {
    m.slab(x + (sign * (12 + half)) / 2, z, 12 - half, 24, paving, 3);
    m.slab(x, z + (sign * (12 + length)) / 2, 2 * half, 12 - length, paving, 3);
    m.box(x + sign * (half + 0.01), -depth / 2, z, 0.046, depth, 2 * length + 0.08, brass, 1);
    m.box(x, -depth / 2, z + sign * (length + 0.01), 2 * half, 0.01 + depth, 0.046, brass, 1);
    m.box(x + sign * 0.225, -depth + 0.06, z, 0.07, 0.12, 2 * length, dark, 1);
  }

  m.box(x, -depth - 0.04, z, 2 * half, 0.08, 2 * length, dark, 1);
  function barrel(a: number, b: number, r: number, c: number, kind = 1) {
    const g = new T.CylinderGeometry(r, r, b - a, 72).rotateX(Math.PI / 2);
    m.add(g, x, axis, z + (a + b) / 2, c, kind);
  }
  for (const [a, b, r] of [
    [-1.6, -1, 0.176],
    [-1, -0.82, 0.094],
    [0.06, 0.19, 0.076],
    [0.33, 0.68, 0.197],
    [0.68, 1.56, 0.252],
  ] as const) {
    barrel(a, b, r, dark);
    for (const t of [a + 0.01, b - 0.01]) barrel(t - 0.009, t + 0.009, r + 0.008, brass);
    m.box(x, (axis - depth - r) / 2, z + (a + b) / 2, 0.29, depth + axis - r + 0.08, (b - a) * 0.64, dark, 1);
  }
  // Motorized attenuator with a through bore. The witness at the
  // upstream port stays violet as the beam beyond the stop fades.
  for (const r of [0.038, 0.104]) {
    m.add(
      new T.CylinderGeometry(r, r, 0.092, 48, 1, true).rotateX(Math.PI / 2),
      x,
      axis,
      z + well.stop,
      dark,
      1,
    );
  }
  for (const f of [-1, 1]) {
    m.add(new T.RingGeometry(0.038, 0.104, 48), x, axis, z + well.stop + f * 0.046, brass, 1);
  }
  m.box(x, axis - 0.19, z + well.stop, 0.13, 0.2, 0.08, dark, 1);
  // Diffusing witness at the pump exit and crystal.
  barrel(-0.824, -0.818, 0.039, 0x0c0b10, 7);
  barrel(0.054, 0.061, 0.045, 0x101012, 7);
  // A conical vault begins at the lintels. Only the underside of
  // its circular readout emits. The room has no overhead projector.
  const top = height + 0.4;
  for (const [a, b] of [
    [20, 21.8],
    [26.2, 29.8],
    [34.2, 44],
  ] as const)
    m.box((a + b) / 2, 2, -8.15, b - a, 4, 0.3, wall);
  m.box(x, (top + 4) / 2, -8.15, 24, top - 4, 0.3, wall);
  for (const side of [-1, 1]) {
    m.box(x + side * 12.15, top / 2, -2, 0.3, top, 12, wall);
    for (const door of [24, 32]) {
      m.box(door + side * 2.235, 2, -7.98, 0.07, 4, 0.08, brass, 1);
      m.box(door, 4.07, -8, 4.55, 0.14, 0.12, dark);
    }
  }
  m.add(new T.CylinderGeometry(12, 12, top, sides / 2, 1, true, -Math.PI / 2, Math.PI), x, top / 2, z, wall);
  m.add(
    new T.CylinderGeometry(11.9, 11.76, 0.24, sides / 2, 1, true, -Math.PI / 2, Math.PI),
    x,
    0.12,
    z,
    dark,
  );
  m.box(x, top + 0.15, z, 24, 0.3, 24, dark);
  // The receiving plate is recessed in a flared ceramic light well.
  // Glancing light from the rim reaches the short inner face first.
  function sleeve(lo: number, hi: number, bottom: number, top: number, c: number, k: number) {
    m.add(new T.CylinderGeometry(hi, lo, top - bottom, sides, 1, true), x, (top + bottom) / 2, z, c, k);
  }
  sleeve(12, 7.56, 6.25, height - 0.95, 0xb7ad9c, 8);
  sleeve(7.56, 6.98, height - 0.95, height - 0.91, dark, 1);
  sleeve(6.98, 5.55, height - 0.91, height, 0xcac5b9, 9);
  ring(7.0, 0.045, height - 0.91, brass);
  ring(7.52, 0.026, height - 0.95, brass);
  ring(11.96, 0.052, 6.24, dark);
  ring(imageRadius + 0.093, 0.032, height - 0.018, brass);
  m.add(new T.CircleGeometry(imageRadius + 0.056, sides).rotateX(Math.PI / 2), x, height, z, dark, 4);
  const assembly = m.mesh(material);
  // The pane reflects at the walk surface. Refraction displaces the hardware below.
  const cover = new T.Mesh(new T.PlaneGeometry(2 * half, 2 * length).rotateX(-Math.PI / 2), glazing);
  cover.position.set(x, 0, z);
  assembly.add(cover);
  assembly.updateMatrixWorld(true);
  return assembly;
}

// Sum successive incoherent reflections of the two faces, separately
// for s and p. The image is sampled at the cover, never at the barrel.
const windowFragment =
  extinction +
  `
centroid varying vec3 p;
uniform sampler2D reflectedFloor;
uniform mat4 projectionMatrix;
uniform int pass;
void main(){
  if(pass==1)discard;
  float c=max(.001,normalize(cameraPosition-p).y);
  float t=sqrt(1.-(1.-c*c)/2.3104);
  vec2 a=vec2(c-1.52*t,1.52*c-t)/vec2(c+1.52*t,1.52*c+t);
  float f=dot(a*a/(1.+a*a),vec2(1.));
  vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  vec3 reflected=textureLod(reflectedFloor,vec2(1.-uv.x,uv.y),.9).rgb;
  gl_FragColor=vec4(reflected*clearPath(distance(p,cameraPosition)),f);
}`;

const shader =
  extinction +
  finishes +
  `
uniform mat4 projectionMatrix;
uniform sampler2D reflectedFloor,exposureMap;
uniform float returnOpening,alignment,aperturePower,pumpPower;
uniform int pass;
uniform float gainSetting;
varying float displacement;
uniform vec3 eye;
uniform vec4 bendPlane;
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
const vec3 centre=vec3(${x}.,0.,${z}.);
const float H=${height},R=${imageRadius};
const vec3 violet=vec3(${colour(pump)
    .toArray()
    .map((c) => Math.max(0, c))
    .join(',')});
vec3 aperture(vec3 opening,vec3 normal,float area){
  vec3 d=opening-p;
  return vec3(max(0.,dot(normal,normalize(d)))*area/(dot(d,d)+area));
}
// Transfer from detector values to radiance is applied at the panel,
// never along a ray in the room. Keep single sites below saturation.
const float panelGain=.32;
vec3 plate(vec2 uv){
  return panelGain*texture2D(exposureMap,uv).rgb*aperturePower;
}
vec3 glassImage(vec3 point,float mip){
  vec4 clip=projectionMatrix*viewMatrix*vec4(point,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  return textureLod(reflectedFloor,vec2(1.-uv.x,uv.y),mip).rgb;
}
void main(){
  int kind=int(surface.w+.5);
  if(pass==1 && p.y<=.001)discard;
  vec3 start=cameraPosition;
  if(pass==6||pass==7)start=mix(start,p,clamp(-dot(bendPlane,vec4(start,1.))/dot(p-start,bendPlane.xyz),0.,1.));
  if(pass==1)start=mix(start,p,-start.y/(p.y-start.y));
  vec3 v=p-centre;
  float radius=length(v.xz);
  vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
  vec3 view=normalize(cameraPosition-p);
  vec2 st=p.xz;
  if(abs(normal.y)<.6)st=abs(normal.x)>.7?p.zy:p.xy;
  if(p.z>4.&&radius>11.8)st=vec2(12.*atan(v.x,v.z),p.y);
  if(kind==8||kind==9)st=vec2(8.*atan(v.x,v.z),length(vec2(radius-R,H-v.y)));
  Finish stone=limestone(st,vec2(2.36,1.58),.42,kind==0?1.:0.);
  if(kind==1||kind==11)stone=bronze(st);
  normal=relief(p,normal,stone.height);
  vec3 albedo=surface.rgb*stone.colour;
  vec3 light=vec3(.018,.021,.029);
  if(kind==8||kind==9){
    float angle=atan(v.x,v.z)*15.2788745;
    float seam=abs(fract(angle+.5)-.5);
    float aa=fwidth(angle);
    float edge=1.-smoothstep(.006,.009+min(.25,aa),seam);
    albedo*=1.-edge*.72;
  }
  light+=vec3(.32,.44,.68)*aperture(vec3(32.,2.,-8.3),normal,5.)*1.1;
  light+=vec3(.45,.32,.19)*aperture(vec3(24.,2.,-8.3),normal,4.)*(.12+.68*returnOpening*alignment);
  // Integrate the same measured field over sixteen patches. A
  // Lambertian emitter sends power into the lower hemisphere only.
  if(p.y<H-.01&&aperturePower>0.){
    float size=R*.5;
    float area=size*size/3.141593;
    for(int i=0;i<16;i++){
      ivec2 tile=ivec2(i%4,i/4);
      vec2 at=(vec2(tile)-1.5)*size;
      vec3 ray=vec3(at.x,H,at.y)-v;
      float distance2=dot(ray,ray);
      float angles=max(0.,dot(normal,ray))*ray.y/distance2;
      vec3 radiance=textureLod(exposureMap,(vec2(tile)+.5)/4.,8.).rgb*panelGain*aperturePower;
      light+=radiance*angles*area/(distance2+area)*clearPath(sqrt(distance2));
    }
  }
  float occ=1.-.6*exp(-3.3*length(p-eye+vec3(0.,1.62,0.)));
  vec3 color=light*albedo*occ;
  if(kind==4){
    vec2 uv=.5+v.xz/(2.*R);
    // Tiled black detector glass around the illuminated part of the readout.
    vec2 gap=abs(fract(v.xz/.54+.5)-.5);
    vec2 w=min(vec2(.49),fwidth(v.xz)/.54);
    vec2 seam=1.-smoothstep(vec2(.0),.005+w,gap);
    color=.031*light+plate(uv)*(1.-.25*max(seam.x,seam.y));
  }
  if(kind==3){

    float d=100.;
    const float tracks[6]=float[6](${tracks.map((t) => t.toFixed(1)).join(',')});
    for(int i=0;i<6;i++)if(abs(radius-tracks[i])<abs(d))d=radius-tracks[i];
    float seam=abs(d);
    float footprint=max(.0006,fwidth(radius));
    float f=.088+.86*pow(1.-abs(view.y),5.);
    vec3 shine=glassImage(p,1.2);
    color=mix(color,shine,f);
    // Integrate over the part of a rounded brass shoulder covered
    // by this pixel. At the far side one pixel may span both lips.
    if(seam<.05+.5*footprint){
      float a=max(-.05,d-.5*footprint), b=min(.05,d+.5*footprint);
      vec2 radial=v.xz/max(.01,radius);
      vec3 metal=vec3(0.);
      for(int j=0;j<12;j++){
        float at=mix(a,b,(float(j)+.5)/12.);
        if(abs(at)<.006)continue;
        float slope=at/.12;
        vec3 N=normalize(vec3(radial.x*slope,1.,radial.y*slope));
        vec3 reflected=reflect(-view,N);
        vec2 field=(v.xz+reflected.xz*(H/max(.01,reflected.y)))/(2.*R);
        vec3 spec=vec3(0.);
        if(length(field)<.5&&reflected.y>0.){
          spec=textureLod(exposureMap,.5+field,6.).rgb*panelGain*aperturePower*clearPath(H/reflected.y);
        }
        metal+=(light*.4+spec*.68)*vec3(.85,.58,.25);
      }
      color=mix(color,metal/12.,clamp((b-a)/footprint,0.,1.));
    }
  }
  if(p.y<-.01){
    // Within the sealed cassette, only the actual pump travels a
    // luminous line. Limit the integral to the gap before the crystal.
    view=normalize(cameraPosition-p-vec3(0.,displacement,0.));
    vec3 d=-view;
    vec3 start= v+view*(-v.y/max(.0001,view.y));
    vec2 b=start.xy-vec2(0.,${well.axis});
    float t=clamp(-dot(b,d.xy)/max(.0001,dot(d.xy,d.xy)),0.,length(v-start));
    float zz=start.z+t*d.z;
    float a=length(b+t*d.xy);
    float width=max(.0025,length(fwidth(v))*.4);
    float beam=exp(-a*a/(width*width))*.0025/width*step(-.82,zz)*step(zz,.061);
    float spill=1./(1.+330.*dot(v.xy-vec2(0.,${well.axis}),v.xy-vec2(0.,${well.axis})));
    float power=zz<${well.stop}?1.:gainSetting;
    float localPower=v.z<${well.stop}?1.:gainSetting;
    color=light*albedo*.92+violet*pumpPower*(beam*8.*power+(spill*3.4+.12)*albedo*localPower+
      (kind==7?1.6*localPower:0.));
  }
  gl_FragColor=vec4(color*clearPath(length(p-start)),1.);
}`;
export function detectorVault(shared: Record<string, T.IUniform>) {
  const readout = coincidences();
  const returnOpening = { value: 0 };
  const material = new T.ShaderMaterial({
    vertexShader:
      'varying float displacement;\n' +
      vertexShader.replace(
        'p=world.xyz;',
        `p=world.xyz;
    displacement=0.;
    if(world.y<0. && cameraPosition.y>0.){
      // Apparent depth of an object seen through the parallel cover.
      float rise=0.;
      for(int k=0;k<3;k++){
        vec3 view=normalize(cameraPosition-world.xyz-vec3(0.,rise,0.));
        rise=${well.glass}*(1.-view.y/sqrt(1.52*1.52-1.+view.y*view.y));
      }
      displacement=rise;
      world.y+=rise;
    }`,
      ),
    fragmentShader: 'uniform sampler2D grain;\n' + shader,
    uniforms: { ...shared, ...readout.local, returnOpening },
    side: T.DoubleSide,
  });
  const glazing = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: windowFragment,
    uniforms: shared,
    transparent: true,
    depthWrite: false,
  });
  const group = structure(material, glazing);
  return {
    ...readout,
    group,
    material,
    setOpening(gap: number) {
      returnOpening.value = gap / 2.24;
    },
  };
}
