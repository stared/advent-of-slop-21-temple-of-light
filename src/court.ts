import * as T from 'three';
import { cassette } from './cassette.ts';
import { Mason } from './vault.ts';
import { court, well, tracks } from './courtPlan.ts';
import { coincidences } from './coincidences.ts';
import { imageRadius, colour, pump, waistMetres, divergence } from './pairs.ts';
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
  cassette(m, sides);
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
  const cover = new T.Mesh(new T.CircleGeometry(well.radius, sides).rotateX(-Math.PI / 2), glazing);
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
// Soft footprint of the supports on the bed below the glass.
float contact(vec2 at, vec2 mid,vec2 span){
  vec2 q=max(abs(at-mid)-span,vec2(0.));
  return exp(-16.*length(q));
}
float obscured(vec3 point,vec3 ray,vec3 lo,vec3 hi){
  vec3 inv=1./(ray+vec3(1.e-7));
  vec3 a=(lo-point)*inv,b=(hi-point)*inv;
  vec3 first=min(a,b),last=max(a,b);
  float near=max(first.x,max(first.y,first.z));
  float far=min(last.x,min(last.y,last.z));
  return near>.0001 && near<1. && far>near?1.:0.;
}
float throughWell(vec3 q,vec3 ray){
  if(q.y>=-.01)return 1.;
  vec3 hit=q+ray*(-q.y/ray.y);
  if(length(hit.xz)>${well.radius})return 0.;
  float mask=obscured(q,ray,vec3(-.14,-.615,-1.58),vec3(.14,-.305,-1.03));
  vec3 p=vec3(abs(q.x),q.yz);
  vec3 r=vec3(ray.x*(q.x<0.?-1.:1.),ray.yz);
  mask+=obscured(p,r,vec3(.92,-.61,.51),vec3(1.43,-.25,.82));
  mask+=obscured(p,r,vec3(.28,-.53,.56),vec3(.93,-.33,.77));
  mask+=obscured(q,ray,vec3(-.274,-.65,.37),vec3(.274,-.19,.96));
  return 1.-min(mask,1.);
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
  if(p.y<-.01){
    // Ground porcelain, blued steel and polished brass. Coarse stone
    // relief would change the reflected angular distribution here.
    if(kind==12||kind==14)stone=Finish(vec3(.992+.024*fleck(st*260.)),0.,.26,0.);
    if(kind==13)stone=Finish(vec3(1.),0.,.07,0.);
  }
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
  vec3 blue=vec3(32.,2.,-8.3)-p,amber=vec3(24.,2.,-8.3)-p;
  light+=vec3(.32,.44,.68)*aperture(vec3(32.,2.,-8.3),normal,5.)*1.1*throughWell(v,blue);
  light+=vec3(.45,.32,.19)*aperture(vec3(24.,2.,-8.3),normal,4.)*(.12+.68*returnOpening*alignment)*throughWell(v,amber);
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
      light+=radiance*throughWell(v,ray)*angles*area/(distance2+area)*clearPath(sqrt(distance2));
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
    // The direction after the second face is parallel to the
    // original ray. Follow only the air below the 48 mm glass pane.
    view=normalize(cameraPosition-p-vec3(0.,displacement,0.));
    vec3 d=-view;
    vec3 below=v+view*max(0.,(-${well.glass}-v.y)/max(.0001,view.y));
    vec2 b=below.xy-vec2(0.,${well.axis});
    float t=clamp(-dot(b,d.xy)/max(.0001,dot(d.xy,d.xy)),0.,length(v-below));
    float zz=below.z+t*d.z;
    vec2 radial=b+t*d.xy;
    float a=length(radial);
    // Convolve the transverse Gaussian with a pixel footprint.
    // Integrated line energy is conserved as the waist narrows.
    float sigma2=.25*(${waistMetres ** 2}+${divergence ** 2}*pow(abs(zz-${well.crystal}),2.));
    float pixel=max(.00001,length(fwidth(radial)));
    float width=sqrt(sigma2+pixel*pixel/12.);
    float beam=exp(-.5*a*a/(width*width))*.001/(width*max(.001,length(d.xy)));
    beam*=step(${well.exit},zz)*step(zz,${well.crystal});
    beam*=zz<${well.stop}?1.:gainSetting;
    // Unfold the right-angle port about the splitting plane. The
    // side beam passes through a waist the same distance beyond it.
    vec2 g=below.yz-vec2(${well.axis},${well.stop});
    float along=clamp(-dot(g,d.yz)/max(.0001,dot(d.yz,d.yz)),0.,length(v-below));
    float xx=below.x+along*d.x;
    vec2 offset=g+along*d.yz;
    float focus=xx-${well.crystal - well.stop};
    float variance=.25*(${waistMetres ** 2}+${divergence ** 2}*focus*focus);
    vec2 grad=fwidth(offset);
    float sideWidth=sqrt(variance+dot(grad,grad)/12.);
    float rejected=1.-gainSetting;
    beam+=rejected*exp(-.5*dot(offset,offset)/(sideWidth*sideWidth))*.001/(sideWidth*max(.001,length(d.yz)))*
       step(0.,xx)*step(xx,${well.dump - 0.003});
    // Diffusing faces at the head and crystal illuminate only the
    // facing half-space. No violet spot behind the laser or collector.
    vec3 toSource=vec3(0.,${well.axis},${well.exit})-v;
    vec3 toCrystal=vec3(0.,${well.axis},${well.crystal})-v;
    float spill=max(0.,dot(normal,normalize(toSource)))*max(0.,-normalize(toSource).z)/
       (1.+310.*dot(toSource,toSource));
    spill+=gainSetting*max(0.,dot(normal,normalize(toCrystal)))*max(0.,normalize(toCrystal).z)/
       (1.+520.*dot(toCrystal,toCrystal));
    vec3 toTrap=vec3(${well.dump - 0.003},${well.axis},${well.stop})-v;
    spill+=rejected*max(0.,dot(normal,normalize(toTrap)))*max(0.,normalize(toTrap).x)/
       (1.+410.*dot(toTrap,toTrap));
    float port=kind==7?(v.z<${well.stop}?1.:gainSetting):0.;
    if(kind==15)port=.65*rejected;
    float ground=1.-smoothstep(.0,.14,v.y+${well.depth});
    float support=contact(v.xz,vec2(${well.dump + 0.177},${well.stop}),vec2(.15,.13))+
       contact(v.xz,vec2(0.,${well.rotor}),vec2(.06,.046))+
       contact(v.xz,vec2(0.,-1.31),vec2(.17,.25))+
       contact(v.xz,vec2(0.,${well.stop}),vec2(.066,.055))+
       contact(v.xz,vec2(0.,${well.crystal}),vec2(.05,.022))+
       contact(v.xz,vec2(0.,${well.branch}),vec2(.27,.29))+
       contact(vec2(abs(v.x),v.z),vec2(1.17,${well.branch}),vec2(.22,.19));
    float occlusion=1.-.85*ground*min(1.,support);
    // Specular highlights follow the actual emissive sites and the
    // two open passages. Rays beyond the retaining rim are blocked.
    vec3 outgoing=reflect(-view,normal);
    vec3 high=vec3(0.);
    if(outgoing.y>0.){
      vec3 r=outgoing*((H-v.y)/outgoing.y);
      vec2 uv=.5+(v.xz+r.xz)/(2.*R);
      if(length(uv-.5)<.5){
        float blur=clamp(log2(1.+stone.roughness*stone.roughness*length(r)*1024./(2.*R)),0.,9.);
        high=textureLod(exposureMap,uv,blur).rgb*panelGain*aperturePower*throughWell(v,r)*clearPath(length(r));
      }
    }
    float c=min(1.,abs(dot(normal,view)));
    vec3 base=kind==1?albedo:vec3(kind==13?.013:.04);
    vec3 spec=mix(base,vec3(1.),pow(1.-c,5.));
    float lightwell=.36+.64*max(0.,normal.y);
    // Specular return from the two corridors on the curved fittings.
    // These are the same apertures that supply diffuse illumination.
    high+=vec3(.32,.44,.68)*1.1*throughWell(v,blue)*5./(dot(blue,blue)+5.)*
      glossLobe(normal,view,normalize(blue),max(.31,stone.roughness));
    high+=vec3(.45,.32,.19)*(.12+.68*returnOpening*alignment)*throughWell(v,amber)*4./(dot(amber,amber)+4.)*
      glossLobe(normal,view,normalize(amber),max(.31,stone.roughness));
    color=(light*lightwell*albedo+high*spec)*occlusion;
    color+=violet*pumpPower*(beam*4.+spill*albedo*3.+1.6*port);
  }
  gl_FragColor=vec4(color*clearPath(length(p-start)),1.);
}`;
export function detectorVault(shared: Record<string, T.IUniform>) {
  const readout = coincidences();
  const returnOpening = { value: 0 };
  const material = new T.ShaderMaterial({
    vertexShader:
      'uniform float rotorAngle; varying float displacement;\n' +
      vertexShader.replace(
        'p=world.xyz;',
        `if(finish.w==14.){
      float a=cos(rotorAngle),b=sin(rotorAngle);
      mat2 turn=mat2(a,b,-b,a);
      vec2 axis=vec2(${x}.,${well.axis});
      world.xy=axis+turn*(world.xy-axis);
      n.xy=turn*n.xy;
    }
    p=world.xyz;
    displacement=0.;
    // Coplanar paving may lie a few ulps below zero after rotation.
    // Only vertices under the pane participate in refraction.
    if(world.y<-.00001 && cameraPosition.y>0.){
      // Apparent depth of an object seen through the parallel cover.
      float rise=0.;
      for(int k=0;k<3;k++){
        vec3 view=normalize(cameraPosition-world.xyz-vec3(0.,rise,0.));
        rise=min(-world.y,${well.glass})*(1.-view.y/sqrt(1.52*1.52-1.+view.y*view.y));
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
