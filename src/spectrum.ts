import { spillThroughCourt } from './courtLight.ts';
import { fromSlit } from './roofPaths.ts';
import { theatre } from './lanterns.ts';
import { inlets, inletZ, radius, illumination, separation, stops, field } from './colourPlan.ts';
import { rainColumn } from './sheet.ts';
import { extinction, galleryAir } from './transport.ts';
import { waterOptics } from './basin.ts';
import { foldLight } from './fold.ts';
import { finishes } from './finishes.ts';
import * as T from 'three';
import { vertexShader } from './light.ts';
import { tilt } from './sun.ts';
import { sunlight, cellOptics, solarTable, resolution, obliquity } from './eclipse.ts';
import { photosphere } from './heliograph.ts';
import { roof, eastWall, incidence, spectralStrips, spectrum, low, high } from './grating.ts';
import { cloister } from './return.ts';

const spectralBand = `const vec3 slit=vec3(${roof.x}.,${roof.y}.,${roof.z});
const float width=${roof.width}, halfLength=${roof.length / 2}.;
const float period=${roof.period}., solar=${incidence};
vec3 integralTo(float nm){
  float index=clamp(nm-${low}.,0.,${high - low}.);
  int i=min(${high - low - 1},int(index));
  return mix(texelFetch(integral,ivec2(i,0),0).rgb,
    texelFetch(integral,ivec2(i+1,0),0).rgb,index-float(i));
}
float sinX(float dx,float h){return dx*inversesqrt(max(.0000001,dx*dx+h*h));}
vec3 band(vec3 q){
  float h=max(.0001,slit.y-q.y), dx=q.x-slit.x;
  float shortEdge=period*(solar+sinX(dx-.5*width,h));
  float longEdge=period*(solar+sinX(dx+.5*width,h));
  return integralTo(longEdge)-integralTo(shortEdge);
}
`;
const sightline = `float sight(vec3 q,int i,bool disperse){
  vec2 rel=q.xz-eye.xz-(q.y-.9)*(disperse?angles[i]:slopes[i]);
  if(disperse)rel.x*=(slit.y-.9)/max(.001,slit.y-q.y);
  vec2 uv=rel/vec2(3.12,1.64)+.5;
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return 1.;
  vec2 tile=vec2(i%8,i/8);
  return texture(solarDepth,vec3((uv+tile)/8.,.5-.46*(q.y-.9)-.00166));
}
bool nearShadow(vec3 q){
  return q.y<1.98&&abs(q.z-eye.z)<.83&&abs(q.x-eye.x)<2.78;
}
// Each tile sees a different strip of the slit. Covering the short-wave
// side shifts the hue as well as the power, on the floor and in a pickup.
// Every depth stratum spans the full wavelength interval. In the air
// cycle through four different shadow rays inside each strip. Every
// four steps therefore include all 32 views of the visitor. A solid
// receiver uses all 32 at once (one ray per strip).
vec3 visibleBand(vec3 q,int raysPerStrip,int layer){
  vec3 flux=vec3(0.);
  float dx=q.x-slit.x+.5*width,h=slit.y-q.y;
  vec3 previous=integralTo(period*(solar+sinX(dx,h)));
  for(int j=0;j<32/raysPerStrip;j++){
    int i=raysPerStrip*j+(layer+3*j)%raysPerStrip;
    float edge=dx-width*float((j+1)*raysPerStrip)/32.;
    vec3 next=integralTo(period*(solar+sinX(edge,h)));
    if(abs(q.z-slit.z+h*angles[i].y)<=halfLength)flux+=(previous-next)*sight(q,i,true);
    previous=next;
  }
  return flux;
}
`;
const strips = spectralStrips();
const fragment =
  photosphere +
  `
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
uniform vec3 eye;
uniform mat4 projectionMatrix;
uniform sampler2D angleNorth,angleSouth,angleBend;
uniform vec4 bendPlane;
uniform sampler2D grain, reflectedFloor, integral, skyTable, foldView;
uniform highp sampler2DShadow solarDepth;
uniform int pass;
uniform float alignment, gap;
uniform vec2 angles[32];

const vec3 sun=vec3(1.,.839,.66);
const vec3 sky=vec3(.36,.60,.82);

${finishes}
${extinction}
${rainColumn}
${foldLight}
${waterOptics}

${spectralBand}
${fromSlit}
${sightline}
${theatre}
${spillThroughCourt}
${cellOptics}
// Intersection of the solar crescent with the rectangle subtended by
// the grating. Use first-order angular coordinates on the solar tangent plane.
float cdf(vec2 a){
  vec2 uv=clamp(a*.5+.5,0.,1.);
  vec2 bytes=texture2D(skyTable,(uv*${resolution}.+.5)/${resolution + 1}.).rg;
  return dot(bytes,vec2(256.,1.)/257.);
}
float lateral(vec3 q,float distanceToRoof){
  float r=max(.00001,solarTangent*distanceToRoof);
  float dz=q.z-slit.z;
  if(abs(dz)<halfLength-r)return 1.;
  return cdf(vec2(1.,(halfLength-dz)/r))-cdf(vec2(1.,(-halfLength-dz)/r));
}
float whiteSlit(vec3 q,float h){
  vec2 radius=max(vec2(.00001),h*solarTangent*vec2(${obliquity * obliquity},${obliquity}));
  vec2 delta=q.xz-slit.xz+vec2(.62*h,0.);
  vec2 size=vec2(width*.5,halfLength);
  if(any(greaterThan(abs(delta),size+radius)))return 0.;
  if(all(lessThan(abs(delta),size-radius)))return 1.;
  vec2 lo=(-size-delta)/radius,hi=(size-delta)/radius;
  return max(0.,cdf(hi)-cdf(vec2(lo.x,hi.y))-cdf(vec2(hi.x,lo.y))+cdf(lo));
}
float whiteVisibility(vec3 q,float h){
  float clear=whiteSlit(q,h);
  if(clear<=0.||!nearShadow(q))return clear;
  // The sky integral gives the exact unobstructed footprint. Estimate
  // only the conditional fraction that clears the visitor. Both sides
  // of the shadow atlas therefore agree in unoccluded air.
  float included=0.,passed=0.;
  for(int i=0;i<32;i++){
    vec2 offset=q.xz-slit.xz+h*slopes[i];
    float weight=rectCoverage(offset,vec2(.5*width,halfLength),h,i);
    included+=weight;
    passed+=weight*sight(q,i,false);
  }
  return clear*(passed+.00001)/(included+.00001);
}

// The spectrum seen by a droplet and by the stone immediately
// below it has the same pupil, including any parts hidden by the visitor.
vec3 dispersedLight(vec3 q,float dist,int raysPerStrip,int layer){
  if(nearShadow(q))return visibleBand(q,raysPerStrip,layer);
  return band(q)*lateral(q,dist);
}

vec3 irradiance(vec3 q,vec3 nn){
  float h=slit.y-q.y;
  if(h<.001 || abs(q.z-slit.z)>halfLength+.21)return vec3(0.);
  if(q.x>slit.x-width*.5){
    vec3 incoming=normalize(vec3(slit.x-q.x,h,0.));
    float irradiance=dot(incoming,nn)/max(.07,incoming.y);
    vec3 flux=dispersedLight(q,length(slit.xy-q.xy),1,0);
    return ${illumination}*max(0.,irradiance)*roofPath(q)*max(vec3(0.),flux);
  }
  if(abs(q.x-slit.x+.62*h)>.7)return vec3(0.);
  return sun*2.7*max(0.,dot(nn,normalize(vec3(.62,1.,0.))))*roofPath(q)*whiteVisibility(q,h)*clippedByMirror(q);
}

// The solar disc broadens the edge of the undispersed footprint.
// Intersect the sheared slab with the sight line before integrating.
vec2 interval(float x,float v,float radius){
  float scale=1./(abs(v)<.00001?.00001:v);
  return -x*scale+vec2(-1.,1.)*abs(scale)*radius;
}
// Accumulate optical depth in travel order. In each cell integrate
// transmittance analytically for the locally sampled droplet density.
// The same parcel both attenuates and scatters the incident light.
float scatterStep(vec3 q,float ds,inout float reach){
  float wet=mist*condensed(q);
  float extinction=dry+wet;
  float passThrough=exp(-extinction*ds);
  float scattered=reach*(1.-passThrough)*(.0015+wet)/(.0045*extinction);
  reach*=passThrough;
  return scattered;
}
// Clip the ray to a half-space a+b*t>=0, including parallel sightlines.
vec2 intersectSide(vec2 limits,float a,float b){
  if(abs(b)<1.e-7)return a<0.?vec2(0.):limits;
  if(b>0.)limits.x=max(limits.x,-a/b);
  else limits.y=min(limits.y,-a/b);
  return limits;
}
vec3 scatter(vec3 ro,vec3 rd,float limit){
  vec2 z=interval(ro.z-slit.z,rd.z,halfLength+.18);
  z=vec2(max(0.,z.x),min(limit,z.y));
  if(z.y<=z.x)return vec3(0.);
  vec2 cone=interval(ro.x-slit.x+.62*(slit.y-ro.y),rd.x-.62*rd.y,width*.5+.14);
  vec2 white=vec2(max(z.x,cone.x),min(z.y,cone.y));
  float zero=0.;
  if(white.y>white.x){
    float dd=(white.y-white.x)/12.;
    float reach=galleryPath(ro,ro+rd*white.x);
    for(int i=0;i<12;i++){
      float t=white.x+(float(i)+.5)*dd;
      vec3 q=ro+t*rd;
      float h=max(.001,slit.y-q.y);
      float hit=whiteVisibility(q,h)*clippedByMirror(q);
      zero+=scatterStep(q,dd,reach)*hit*roofPath(q);
    }
  }
  float forward=max(0.,dot(rd,normalize(vec3(.62,1.,0.))));
  vec3 result=sun*zero*(.056+.204*pow(forward,9.));
  // Bound both sides of the diffracted fan, allowing the full
  // width of the grating and the extreme slopes of the solar limb.
  vec2 rel=ro.xy-slit.xy;
  z=intersectSide(z,-rel.y,-rd.y);
  z=intersectSide(z,rel.x+.22*rel.y+.5*width,rd.x+.22*rd.y);
  z=intersectSide(z,-rel.x-6.*rel.y+.5*width,-rd.x-6.*rd.y);
  if(z.y<=z.x)return result;
  float reach=galleryPath(ro,ro+rd*z.x);
  float steps=(z.y-z.x)/32.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<32;i++){
    float t=z.x+(float(i)+jitter)*steps;
    vec3 q=ro+rd*t;
    vec2 up=slit.xy-q.xy;
    float dist=length(up);
    float forward=max(0.,dot(rd.xy,up)/max(.01,dist));
    float weight=scatterStep(q,steps,reach)*roofPath(q)*(.15+.52*pow(forward,9.));
    result+=dispersedLight(q,dist,4,i)*weight*dist/max(.15,up.y);
  }
  return max(vec3(0.),result);
}

// These isolated side pools have no moving source. The virtual camera
// supplies the undistorted reflection at the actual water plane.
vec3 poolColour(vec3 v,vec2 screen,vec3 illumination){
  vec3 normal=vec3(0.,1.,0.);
  vec3 image=textureLod(reflectedFloor,screen,.5).rgb;
  vec3 d=refract(-v,normal,etaWater);
  vec2 centre=vec2(32.,-44.5)+sign(p.xz-vec2(32.,-44.5))*vec2(6.6,18.);
  vec2 wall=bankDistances(p.xz-centre,vec2(4.35,7.56),d.xz);
  float toBed=-1.08/d.y;
  float lengthInside=min(toBed,min(wall.x,wall.y));
  vec3 bed=p+d*lengthInside;
  vec2 stone=lengthInside>=toBed?bed.xz:(wall.x<wall.y?bed.zy:bed.xy);
  Finish lining=limestone(stone,vec2(.73,.48),.43,1.);
  vec3 absorbed=exp(-vec3(.54,.185,.126)*lengthInside);
  vec3 returnLight=vec3(.21,.236,.218)*illumination*lining.colour;
  vec3 under=returnLight*absorbed+vec3(.024,.043,.053)*illumination*(1.-absorbed);
  return mix(under,image,waterReflectance(dot(normal,v)));
}

// Analytic form factor of a long emitting strip. Integrate both cosines
// and inverse square falloff over the visible length. The transverse
// coordinate is approximated by the strip centre with finite width.
uniform vec4 patches[${strips.patches.length}];
uniform vec3 energy[${strips.patches.length}];
float strip(vec2 at,float size,vec2 outward,vec3 nn,vec2 ends){
  vec2 u=at-p.xy;
  float facing=-dot(outward,u);
  if(facing<=0.)return 0.;
  float a=dot(nn.xy,u);
  vec2 z=ends-p.z;
  if(nn.z>.0001)z.x=max(z.x,-a/nn.z);
  else if(nn.z<-.0001)z.y=min(z.y,-a/nn.z);
  else if(a<=0.)return 0.;
  if(z.y<=z.x)return 0.;
  float r2=dot(u,u)+size*size/12.;
  float r=sqrt(r2);
  vec2 integral=(a/r2*(z/(r2+z*z)+atan(z/r)/r)-nn.z/(r2+z*z))*.5;
  float path=length(vec2(r,clamp(0.,z.x,z.y)));
  return max(0.,facing*(integral.y-integral.x)*clearPath(path)/3.14159265);
}
vec3 stoneReturn(vec3 nn){
  vec2 extent=slit.zz+vec2(-halfLength,halfLength);
  vec2 white=vec2(slit.x-${tilt}*slit.y,0.);
  vec2 up=vec2(0.,1.);
  // The portion intercepted by the turning mirror never hits this floor.
  float zero=strip(white,width,up,nn,vec2(extent.x,turn.z-halfMirror))
            +strip(white,width,up,nn,vec2(turn.z+halfMirror,extent.y));
  vec3 colour=sun*2.7*zero*width*.42*clearPath(length(slit.xy-white));
  vec3 dispersed=vec3(0.);
  for(int i=0;i<${strips.patches.length};i++){
    vec4 patchInfo=patches[i];
    vec2 normal=patchInfo.w>.5?vec2(-1.,0.):up;
    float fraction=strip(patchInfo.xy,patchInfo.z,normal,nn,extent);
    dispersed+=energy[i]*fraction*clearPath(length(slit.xy-patchInfo.xy));
  }
  return colour+max(vec3(0.),dispersed)*width*${illumination}*vec3(.39,.35,.29);
}

vec3 indirect(vec3 at,vec3 nn,float r){
  vec3 d=at-p;
  return vec3((.1+.9*max(0.,dot(normalize(d),nn)))*(r*r/(r*r+dot(d,d))));
}
void main(){
  vec3 nn=(gl_FrontFacing?1.:-1.)*normalize(n);
  vec3 v=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==6||pass==7)ro=mix(ro,p,clamp(-dot(bendPlane,vec4(ro,1.))/dot(p-ro,bendPlane.xyz),0.,1.));
  if(pass==4)ro=mix(ro,p,clamp(-aboveMirror(ro)/dot(p-ro,mirrorNormal),0.,1.));
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  float distanceToEye=length(ro-p);
  int kind=int(surface.w+.5);
  if(kind==11)kind=1;
  if(kind==12)kind=3;
  vec2 uv=p.xz;
  if(abs(nn.x)>.67)uv=p.zy;
  else if(abs(nn.z)>.67)uv=p.xy;
  vec2 tile=vec2(2.25,1.5);
  if(kind==2&&abs(p.z-slit.z)<7.501)tile=vec2(2.,1.25);
  Finish finish=Finish(vec3(1.),0.,.6,0.);
  if(kind==2||kind==0)finish=limestone(uv,tile,kind==2?.91:.21,1.);
  if(kind==13)finish=limestone(uv,tile,.26,0.);
  if(kind==1)finish=bronze(uv);
  vec3 base=surface.rgb*finish.colour;
  nn=relief(p,nn,finish.height);
  float along=clamp(p.z,slit.z-halfLength,slit.z+halfLength);
  float central=1.-smoothstep(27.,33.,abs(p.z-slit.z));
  vec3 light=sky*(.022+.012*nn.y);
  light+=central*(
    sky*1.56*indirect(vec3(32.,21.9,along),nn,5.6)
    + stoneReturn(nn)
  );
  if(central<1.){
    light+=fromCourt(p,nn);
    float neck=p.z<-44.?-78.:-11.;
    // Daylight entering the end passage, then returned by the silver.
    if(p.z< -44.)light+=vec3(.39,.40,.34)*.49*indirect(vec3(32.4,2.1,neck-.72),nn,2.52);
    light+=sky*.117*indirect(vec3(27.,2.,neck),nn,4.5);
    light+=sky*.21*indirect(vec3(32.,2.4,p.z<-44.?-72.:-17.),nn,3.54);
    light+=vec3(.39,.46,.54)*.27*indirect(vec3(32.,1.96,p.z<-44.?-75.5:-13.5),nn,2.3);
    light+=sun*alignment*gap*.31*indirect(vec3(14.5,2.,-11.),nn,3.22);
  }
  if(p.x<24.&&abs(p.z+48.)<9.){
    light+=sun*.27*indirect(vec3(14.55,3.54,-47.6),nn,2.4)*(1.-footprint.w)*smoothstep(14.42,14.54,p.x);
    light+=sun*.56*indirect(vec3(20.56,3.55,-50.05),nn,1.44);
    light+=sky*.35*indirect(vec3(16.,1.8,-48.3),nn,2.15);
  }
  // The downstage face of the shutter sees only the water room.
  if(p.x<shutterX && abs(p.z+47.)<3.){
    vec3 tint=vec3(.017,.041,.054)*(.65+.35*nn.y);
    light=mix(tint,light,smoothstep(.15,4.6,lift));
  }
  float edgeAO=min(min(abs(p.x-16.),abs(${eastWall}.-p.x)),min(abs(p.z+73.),abs(p.z+16.)));
  float occ=nn.y>.7?.39+.61*smoothstep(.03,1.45,edgeAO):.29+.71*smoothstep(0.,1.35,p.y);
  if(kind==2)occ*=.36+.64*smoothstep(.07,.53,length(p.xz-eye.xz));
  vec3 incident=irradiance(p,nn);
  mat3 power=collected();
  light+=plasterReturn(p,nn,power);
  vec3 colour=base*max(vec3(0.),light*occ+incident+stageLight(p,nn,power,kind));
  if(kind==2)colour=pickupCover(p,v,colour,incident,power);
  if(kind>=14&&kind<=16){
    int i=kind-14;
    vec3 localView=vec3(-v.z,v.y,v.x);
    float off=length(-localView.zy/min(-.01,localView.x)-axis(float(i-1)*${separation}));
    float axial=max(.1,-localView.x);
    float radiance=beamProfile(vec2(off,0.))/(fieldArea*${field.pupil ** 2}*pow(axial,4.));
    colour=colour*.015+max(vec3(0.),power[i])*radiance;
  }
  if(kind==7||kind==8||kind==9){
    if(pass<=1||(pass==7&&kind==7)){
      vec4 c=projectionMatrix*viewMatrix*vec4(p,1.);
      vec2 uv=.5+.5*c.xy/c.w;
      uv.x=1.-uv.x;
      vec3 image=kind==7?texture2D(angleNorth,uv).rgb:kind==8?texture2D(angleSouth,uv).rgb:texture2D(angleBend,uv).rgb;
      colour=mix(colour,image,.82);
    }
  }else if(kind==5){
    if(pass<=1&&aboveMirror(cameraPosition)>0.){
      vec4 c=projectionMatrix*viewMatrix*vec4(p,1.);
      vec2 uv=.5+.5*c.xy/c.w;
      uv.x=1.-uv.x;
      colour=.88*texture2D(foldView,uv).rgb+.011*light;
    }else colour=light*vec3(.11,.077,.041);
  }else if(p.x<22.){
    colour+=base*daylightColour*(linkLight(p)*max(0.,dot(-sunlightIntoRain,nn)))*1.58;
  }
  if(kind==1)colour+=light*surface.rgb*(.09+.86*pow(1.-abs(dot(v,nn)),4.));
  if(kind==4){
    // Through the grating each viewing direction admits its own narrow
    // slice of the Sun. The rest of the window transmits diffuse sky.
    float lambda=period*(v.x+solar);
    float y=-v.z/solarTangent;
    float thin=0.;
    for(int i=0;i<16;i++)thin+=solarDisc(vec2((float(i)+.5)/8.-1.,y),.08)/16.;
    float disc=solarRadiance(-v,.08);
    vec3 narrow=max(vec3(0.),integralTo(lambda+2.)-integralTo(lambda-2.));
    colour=sky*.64+sun*disc*74.+narrow*840.*thin;
  }
  if((kind==2||kind==3)&&pass<=1){
    vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
    vec2 screen=.5+.5*clip.xy/clip.w;
    screen.x=1.-screen.x;
    if(kind==3)colour=poolColour(v,screen,light);
    else {
      vec3 reflection=textureLod(reflectedFloor,screen+nn.xz*.11,finish.roughness*5.4).rgb;
      float grazing=pow(1.-abs(v.y),5.);
      float f=(.035+.27*grazing)*(1.-.78*finish.grout)*(1.02-.57*finish.roughness);
      colour=mix(colour,reflection,f);
    }
  }
  float haze=galleryPath(ro,p);
  vec3 air=vec3(.021,.036,.048)*(.16+.84*central);
  if(p.x<shutterX&&lift<.2)air*=.22;
  colour=mix(air,colour,haze);
  colour+=scatter(ro,-v,distanceToEye);
  colour+=sharedAir(ro,-v,distanceToEye);
  if(max(ro.z,p.z)>-23.3&&max(ro.x,p.x)>47.){
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    colour+=lanternAir(ro,-v,distanceToEye,jitter,power);
  }
  gl_FragColor=vec4(colour,1.);
}`;
export function daylight(uniforms: Record<string, T.IUniform>) {
  const angles = sunlight.map(() => new T.Vector2());
  const gap = { value: 0 };
  // Integrate all 32 angular samples over each inlet. The top mip
  // averages equal-area samples on the disk without a GPU readback.
  const integral = { value: spectrum() };
  const buffer = new T.WebGLRenderTarget(192, 64, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: T.LinearMipMapLinearFilter,
    generateMipmaps: true,
  });
  const sampling = new T.ShaderMaterial({
    uniforms: { ...uniforms, integral, angles: { value: angles } },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    uniform highp sampler2DShadow solarDepth;
    uniform vec3 eye;
    uniform vec2 angles[32],slopes[32];
    uniform sampler2D integral;
    ${spectralBand}
    ${sightline}
    ${extinction}
    ${galleryAir}
    ${fromSlit}
    void main(){
      int k=int(gl_FragCoord.x/64.);
      vec2 uv=gl_FragCoord.xy/64.-vec2(float(k),0.);
      float phi=6.2831853*uv.x;
      vec2 at=${radius}*sqrt(uv.y)*vec2(cos(phi),sin(phi));
      vec3 x=vec3(${inlets.join(',')});
      vec3 q=vec3(x[k]+at.x,0.,${inletZ}+at.y);
      vec3 filters=vec3(${stops.join(',')});
      vec3 flux=nearShadow(q)?visibleBand(q,1,0):band(q);
      float path=roofPath(q);
      gl_FragColor=vec4(flux*path*filters[k]*${illumination * Math.PI * radius * radius},1.);
    }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), sampling);
  quad.frustumCulled = false;
  const ortho = new T.OrthographicCamera();
  function collect(renderer: T.WebGLRenderer) {
    renderer.setRenderTarget(buffer);
    renderer.render(quad, ortho);
    renderer.setRenderTarget(null);
  }
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: fragment,
    uniforms: {
      ...uniforms,
      integral,
      pickups: { value: buffer.texture },
      patches: { value: strips.patches },
      energy: { value: strips.energy },
      skyTable: { value: solarTable() },
      gap,
      angles: { value: angles },
    },
    side: T.DoubleSide,
  });
  const { structure, floor, shutter, showGallery } = cloister(mat);
  const group = new T.Group();
  group.add(structure, floor, shutter);
  function prepare(x: number, opening: number) {
    gap.value = opening / 2.24;
    for (let i = 0; i < sunlight.length; i++) {
      const s = sunlight[i]!;
      const ax = roof.x + roof.width * ((i + 0.5) / sunlight.length - 0.5);
      const slope = (ax - x) / (roof.y - 0.9);
      angles[i]!.set(slope, s.y * Math.sqrt((1 + slope * slope) / (1 + tilt * tilt)));
    }
  }
  return { angles, group, collect, prepare, floor, mat, shutter, showGallery };
}
