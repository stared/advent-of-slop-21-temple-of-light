import * as T from 'three';
import { cassette } from './cassette.ts';
import { horizon, belt, polish, roof, roofY } from './horizon.ts';
import { cavity, indirectCourt } from './courtLight.ts';
import { Mason } from './vault.ts';
import { court, courtWall, well, tracks } from './courtPlan.ts';
import { coincidences } from './coincidences.ts';
import { imageRadius, colour, pump, waistMetres, divergence } from './pairs.ts';
import { projection, lamps } from './projectors.ts';
import { inlaid, strip, pavingColour } from './courtFloor.ts';
import { inAir, glassAir, nearAir } from './projectorAir.ts';
import { relay } from './relayOptics.ts';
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
  // The conical underside surrounds a continuous matte receiving
  // surface. Two projection axes clear the last annular lip.
  const top = height + 0.4;
  const mid = (courtWall.face + courtWall.back) / 2;
  const thickness = courtWall.face - courtWall.back;
  for (const [a, b] of [
    [20, 21.8],
    [26.2, 29.8],
    [34.2, 44],
  ] as const)
    m.box((a + b) / 2, 2, mid, b - a, 4, thickness, wall);
  m.box(x, (top + 4) / 2, mid, 24, top - 4, thickness, wall);
  for (const side of [-1, 1]) m.box(x + side * 12.15, top / 2, -2, 0.3, top, 12, wall);
  for (const door of [24, 32]) {
    // The trim sits proud of the jamb. Its inside edge must not
    // share a plane with either stone face, even at grazing angles.
    for (const side of [-1, 1]) m.box(door + side * 2.225, 2, -7.98, 0.07, 4, 0.08, brass, 1);
    m.box(door, 4.06, -8, 4.55, 0.14, 0.12, dark);
  }
  horizon(m, sides);
  m.add(
    new T.CylinderGeometry(11.9, 11.76, 0.24, sides / 2, 1, true, -Math.PI / 2, Math.PI),
    x,
    0.12,
    z,
    dark,
  );
  m.box(x, top + 0.15, z, 28, 0.3, 28, dark);
  // The receiving plate is recessed in a flared ceramic light well.
  // Glancing light from the rim reaches the short inner face first.
  function sleeve(lo: number, hi: number, bottom: number, top: number, c: number, k: number) {
    m.add(new T.CylinderGeometry(hi, lo, top - bottom, sides, 1, true), x, (top + bottom) / 2, z, c, k);
  }
  sleeve(roof.outer, roof.radius, roofY(roof.outer), height, roof.colour, 8);
  ring(roof.radius, 0.012, height - 0.006, brass);
  m.add(new T.CircleGeometry(imageRadius + 0.061, sides).rotateX(Math.PI / 2), x, height, z, 0xe7e6e1, 4);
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
  glassAir +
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
  vec3 centre=vec3(${x}.,0.,${z}.);
  vec3 scattered=replayAir(cameraPosition-centre,p-centre);
  gl_FragColor=vec4(reflected*clearPath(distance(p,cameraPosition))+scattered,f);
}`;

const shader =
  extinction +
  finishes +
  lamps +
  inlaid +
  inAir +
  nearAir +
  `
uniform mat4 projectionMatrix;
uniform sampler2D reflectedFloor,exposureMap;
uniform float returnOpening,alignment,pumpPower;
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
// The glass above each detector and its objective sample the same
// valve. One copies the whole image at small scale. The exit pupil
// shows only the tiny angular portion sent towards this eye.
vec3 inspection(vec3 at,vec3 view,int ch,bool lens){
  if(aperturePower==0.||view.y<=0.||(ch==1&&!bothOpen))return vec3(0.);
  vec2 slope=view.xz/max(.01,view.y);
  vec2 site=toCeiling(at,slope);
  vec2 q=vec2(abs(at.x)-${relay.witness},at.z-${relay.z});
  if(ch==0)q.x=-q.x;
  vec2 uv=.5+(lens?site/(2.*fieldRadius):q/${2 * relay.inspection});
  float pixels=length(fwidth(uv))*740.;
  vec3 record=slide(ch,uv,clamp(log2(max(1.,pixels)),0.,9.));
  if(lens){
    if(dot(uv-.5,uv-.5)>.25)return vec3(0.);
    // The view of an exit lens is also a projection path. Test the
    // line to the observer against the same shadow as the ceiling.
    // Stop at shoulder height to avoid self-intersection inside the
    // viewing mask, whose eye point is inside the head mesh.
    int nearest=0;
    float best=1.e4;
    for(int i=0;i<apertureSamples;i++){
      vec2 d=aperturePoint(ch,i).xz-at.xz;
      float r=dot(d,d);
      if(r<best){nearest=i;best=r;}
    }
    vec3 source=aperturePoint(ch,nearest);
    vec2 path=slopeTo(source,eye-centre);
    vec2 outUv=.5+toCeiling(source,path)/(2.*fieldRadius);
    float open=clearLens(ch,nearest,outUv,1.39);
    return record*(open*intensity*aperturePower/(pupilRadius*pupilRadius));
  }
  vec2 atScreen=2.*(uv-.5)*fieldRadius;
  vec2 path=slopeTo(pupil(ch),vec3(atScreen,screenHeight).xzy);
  float pickoff=${(relay.pickOff / (1 - relay.pickOff)) * (imageRadius / relay.inspection) ** 2};
  float c=inversesqrt(1.+dot(path,path));
  float delay=slabFactor(dot(path,path));
  float area=(throwInAir+paneThickness*delay)*(throwInAir+paneThickness*ng2*delay*delay*delay);
  return record*(intensity*aperturePower*pickoff*c*c*c*c/area);
}
// Reproject the field on to every part of the visitor inside a
// projection. The defocused field is a sum over the actual pupil.
vec3 onCloth(vec3 at,vec3 normal){
  vec3 flux=vec3(0.);
  if(!interrupt||aperturePower==0.)return flux;
  for(int ch=0;ch<2;ch++){
    if(ch==1&&!bothOpen)continue;
    if(distance(pupil(ch).xz,at.xz)>pupilRadius+.67*(at.y-pupilY))continue;
    for(int i=0;i<apertureSamples;i++){
      vec3 source=aperturePoint(ch,i);
      vec2 q=slopeTo(source,at);
      vec2 uv=.5+toCeiling(source,q)/(2.*fieldRadius);
      float facing=max(0.,-dot(normal,vec3(q,1.).xzy));
      if(dot(uv-.5,uv-.5)>.25||facing<=0.)continue;
      float power=projectionGain(q,at.y-pupilY-paneThickness);
      float coverage=clearLens(ch,i,uv,at.y);
      flux+=slide(ch,uv,1.25)*(facing*power*coverage);
    }
  }
  return flux*aperturePower*intensity/float(apertureSamples);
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
${indirectCourt}
${polish}
vec3 glassImage(vec3 point,float mip){
  vec4 clip=projectionMatrix*viewMatrix*vec4(point,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  return textureLod(reflectedFloor,vec2(1.-uv.x,uv.y),mip).rgb;
}
void main(){
  int part=int(surface.w+.5);
  bool approach=part==3&&p.y>-.005&&aisleEdge(p.xz-centre.xz)<0.;
  bool causeway=part==${strip}||approach;
  bool band=part>=20&&part<${20 + tracks.length};
  int kind=causeway||band?3:part;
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
  if(kind==3){
    if(causeway)st=vec2(aisleEdge(v.xz),length(v.xz));
    if(band)st=vec2(atan(v.x,v.z)*float(26-part),radius);
  }
  Finish stone=limestone(st,vec2(2.36,1.58),causeway?.95:.42,kind==0?1.:0.);
  if(kind==1||kind==11)stone=bronze(st);
  if(p.y<-.01&&kind!=3){
    // Ground porcelain, blued steel and polished brass. Coarse stone
    // relief would change the reflected angular distribution here.
    if(kind==12||kind==14)stone=Finish(vec3(.992+.024*fleck(st*260.)),0.,.26,0.);
    if(kind==13||kind==16||kind==17)stone=Finish(vec3(1.),0.,.07,0.);
  }
  if(kind!=${belt.part})normal=relief(p,normal,stone.height);
  vec3 albedo=(approach?vec3(${new T.Color(pavingColour).toArray().join(',')}):surface.rgb)*stone.colour;
  if(kind==8)albedo*=facets(v,max(length(dFdx(v)),length(dFdy(v))));
  vec3 blue=vec3(32.,2.,-8.3)-p,amber=vec3(24.,2.,-8.3)-p;
  vec3 light=roomLight(v,normal);
  if(kind==6||kind==11)light+=onCloth(v,normal);
  float occ=1.-.6*exp(-3.3*length(p-eye+vec3(0.,1.62,0.)));
  vec3 color=light*albedo*occ;
  if(kind==${belt.part})color=anamorph(v,normal,view,color);
  if(kind==4){
    vec2 uv=.5+v.xz/(2.*R);
    // The projected image follows the same matte mineral coating
    // even when a visitor cuts it off completely.
    vec3 screen=texture2D(exposureMap,uv).rgb*aperturePower;
    color=light*albedo+screen*mix(vec3(1.),stone.colour,.31);
  }
  if(kind==3){

    float d=100.;
    const float tracks[${tracks.length}]=float[${tracks.length}](${tracks.map((t) => t.toFixed(2)).join(',')});
    for(int i=0;i<${tracks.length};i++)if(abs(radius-tracks[i])<abs(d))d=radius-tracks[i];
    float seam=abs(d);
    float footprint=max(.0006,fwidth(radius));
    float f=(causeway?.175:.078)+.79*pow(1.-abs(view.y),5.);
    vec3 reflectedPoint=p;
    if(band&&view.y>.01){
      // A loaded band is slightly below the datum. The apparent
      // image of the projection descends by twice that displacement.
      vec3 end=v-view*((H-v.y)/view.y)*vec3(1.,-1.,1.);
      reflectedPoint=centre+vec3(end.x,-H,end.z);
    }
    vec3 shine=glassImage(reflectedPoint,causeway?.62:1.26);
    color=mix(color,shine,f);
    float edge=aisleEdge(v.xz);
    float blur=max(.0004,.5*fwidth(edge));
    if(abs(edge)<.06+blur){
      float collar=1.-smoothstep(.013-blur,.013+blur,abs(edge+.024));
      float bracket=1.-smoothstep(.015-blur,.015+blur,abs(edge-.028));
      color=mix(color,(light*.4+shine*.31)*vec3(.85,.58,.25),min(1.,collar+bracket));
    }
    // Integrate over the part of a rounded brass shoulder covered
    // by this pixel. At the far side one pixel may span both lips.
    if(!causeway&&edge>0.&&seam<.05+.5*footprint){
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
          spec=textureLod(exposureMap,.5+field,6.).rgb*aperturePower*clearPath(H/reflected.y);
        }
        metal+=(light*.4+spec*.68)*vec3(.85,.58,.25);
      }
      color=mix(color,metal/12.,clamp((b-a)/footprint,0.,1.));
    }
  }
  if(p.y<-.01&&kind!=3){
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
        high=textureLod(exposureMap,uv,blur).rgb*aperturePower*throughWell(v,r)*clearPath(length(r));
      }
    }
    float c=min(1.,abs(dot(normal,view)));
    vec3 base=kind==1?albedo:vec3(kind==13?.013:.04);
    vec3 spec=mix(base,vec3(1.),pow(1.-c,5.));
    float lightwell=.36+.64*max(0.,normal.y);
    // Specular return from the two corridors on the curved fittings.
    // These are the same apertures that supply diffuse illumination.
    high+=galleryLight()*throughWell(v,blue)*5./(dot(blue,blue)+5.)*
      glossLobe(normal,view,normalize(blue),max(.31,stone.roughness));
    high+=passageLight()*throughWell(v,amber)*4./(dot(amber,amber)+4.)*
      glossLobe(normal,view,normalize(amber),max(.31,stone.roughness));
    color=(light*lightwell*albedo+high*spec)*occlusion;
    color+=belowPane(below,v,0)+belowPane(below,v,1);
    color+=violet*pumpPower*(beam*4.+spill*albedo*3.+1.6*port);
    if(kind==16||kind==17)color+=inspection(v,view,v.x<0.?0:1,kind==17);
  }
  vec3 air=replayAir(start-centre,v+vec3(0.,displacement,0.));
  gl_FragColor=vec4(color*clearPath(length(p-start))+air,1.);
}`;
export function detectorVault(shared: Record<string, T.IUniform>, person: T.Group) {
  const readout = coincidences();
  const projectionPair = projection(person, readout.local);
  const returnOpening = { value: 0 };
  const cavityLight = cavity(
    returnOpening,
    shared.alignment!,
    readout.local.aperturePower,
    projectionPair.uniforms.exposureMap,
  );
  const material = new T.ShaderMaterial({
    vertexShader:
      `uniform float rotorAngle,depression[${tracks.length}]; varying float displacement;\n` +
      vertexShader.replace(
        'p=world.xyz;',
        `if(finish.w==14.){
      float a=cos(rotorAngle),b=sin(rotorAngle);
      mat2 turn=mat2(a,b,-b,a);
      vec2 axis=vec2(${x}.,${well.axis});
      world.xy=axis+turn*(world.xy-axis);
      n.xy=turn*n.xy;
    }
    if(finish.w>=20.&&finish.w<${20 + tracks.length}.)world.y-=depression[int(finish.w)-20];
    p=world.xyz;
    displacement=0.;
    // Coplanar paving may lie a few ulps below zero after rotation.
    // Only vertices under the pane participate in refraction.
    if(world.y<-.00001 && finish.w!=3.&&finish.w<20.&& cameraPosition.y>0.){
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
    uniforms: {
      ...shared,
      ...projectionPair.uniforms,
      returnOpening,
      diffuseField: { value: cavityLight.texture },
    },
    side: T.DoubleSide,
  });
  const glazing = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: windowFragment,
    uniforms: { ...shared, ...projectionPair.uniforms },
    transparent: true,
    depthWrite: false,
  });
  const group = structure(material, glazing);
  return {
    ...readout,
    spill: { courtImage: projectionPair.uniforms.exposureMap, courtPower: readout.local.aperturePower },
    prepare(renderer: T.WebGLRenderer) {
      const changed = readout.prepare(renderer);
      const refresh = projectionPair.draw(renderer, changed);
      cavityLight.illuminate(renderer, refresh);
    },
    invalidate() {
      readout.invalidate();
      projectionPair.invalidate();
    },
    group,
    material,
    setOpening(gap: number) {
      returnOpening.value = gap / 2.24;
    },
  };
}
