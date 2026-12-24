import { groundGlass, bathX, frontBathX, frontWidth, poolWidth, poolLength } from './wake.ts';
import { extinction, exchange, dryScattering, phaseFunction } from './transport.ts';
import { well } from './oculus.ts';
import { columnStep } from './air.ts';
import { cellOptics, pivot } from './eclipse.ts';
import { glass, panelX } from './polariscope.ts';
import { silver } from './cistern.ts';
import { sprayReturn } from './escapedSun.ts';
import { patches } from './immersed.ts';
import { diffuserLight, traveller, escapeLight } from './returnLight.ts';
import { waterImage, waves, bathPaths, bankOptics } from './basin.ts';
import { finishes } from './finishes.ts';
import { instrument } from './heliograph.ts';
export function vertexWithWater(water = '', kind = 12) {
  return `
${water}
attribute vec4 finish;
// At grazing angles a wave triangle may cover only one MSAA sample.
// Interpolating at the pixel centre can put the ray outside the pool.
centroid varying vec3 p;
varying vec3 n, materialPoint;
varying vec4 surface;
void main(){
  surface=finish;
  materialPoint=position;
  n=mat3(modelMatrix)*normal;
  vec4 world=modelMatrix*vec4(position,1.);
  ${water ? `if(finish.w==${kind}.)world.y=elevation(world.xz).y;` : ''}
  p=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
}
export const vertexShader = vertexWithWater();
export const hallVertex = vertexWithWater(waves);
export const optics = `
centroid varying vec3 p;
varying vec3 n,materialPoint;
varying vec4 surface;
uniform mat4 projectionMatrix;
uniform sampler2D grain, reflectedFloor, reflectedWall;

uniform float opening, alignment, gate, edgeZ;
uniform vec3 floorBounce;
uniform vec4 bendPlane;
const float wellRadius=${well.radius};
const float leafTop=${well.lip};
const float leafBottom=${well.lip + well.thickness};
uniform float analyzerPower, reflectionLevel;
uniform int pass;
uniform vec3 eye;
const vec2 slope=vec2(.62,0.);
const vec3 sun=vec3(1.,.695,.366);
// Direct normal irradiance divided by pi in scene radiance units.
const float directSun=12.;
const vec3 sky=vec3(.18,.63,1.);

float noise(vec2 q){return texture2D(grain,q/512.).r-.5;}
const vec2 focus=vec2(0.,-7.5);
const vec2 slitFoot=vec2(-.84,21.32);
const vec2 slitRadius=vec2(.72,.15);
uniform highp sampler2DShadow solarDepth;
uniform vec2 slopes[32];
uniform highp sampler3D cloud;
uniform highp sampler3D columns;
uniform float cloudBlend;
uniform float seconds;

float slit(vec3 x){
  vec2 a=abs(x.xz-x.y*slope-slitFoot)-slitRadius;
  float b=.001+.006*max(0.,3.6-x.y);
  return 1.-smoothstep(-b,b,max(a.x,a.y));
}
// Query the same angular sample on the inward and reflected legs.
float visible(vec3 x,int i,float s){
  vec2 uv=(x.xz-eye.xz-s*(x.y-.9)*slopes[i])/vec2(3.12,1.64)+.5;
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return 1.;
  vec2 tile=vec2(i%8,i/8)+(s<0.?vec2(0.,4.):vec2(0.));
  return texture(solarDepth,vec3((uv+tile)/8.,.5-.46*s*(x.y-.9)-.00166));
}
${instrument}
${cellOptics}
// q is the intersection at the fixed circular stop. The translating
// leaf is just below it. An oblique ray must clear both corners.
float aperture(vec2 q,vec2 slant,int i,mat2 transfer){
  if(opening==0.)return 0.;
  float leaf=slant.y>0.?leafTop:leafBottom;
  float edge=q.y-slant.y*leaf-edgeZ;
  float r=length(q);
  float circle=r-wellRadius;
  if(eclipse.x>0.)circle=max(circle,stopCoordinate(q)-wellRadius*(1.-eclipse.x));
  if(max(circle,edge) < -.1)return 1.;
  vec2 axis=q/max(.00001,r);
  if(eclipse.x>0.&&circle>r-wellRadius){
    float angle=pitchAngle*round(atan(q.y,q.x+.0000001)/pitchAngle);
    axis=vec2(cos(angle),sin(angle));
  }
  float bore=edgeCoverage(circle,solarWidth(i,axis*transfer));
  float slide=edgeCoverage(edge,solarWidth(i,vec2(0.,1.)*transfer-vec2(0.,leaf)));
  return bore*slide;
}
float aperture(vec2 q,vec2 slant,int i,float height){
  return aperture(q,slant,i,mat2(height));
}
${waves}
${bathPaths}
${bankOptics}
// Crossing of the incident ray with the walkway plane. The reflected
// leg crosses it farther west while the water is below the coping.
vec3 incidentFoot(vec2 q,vec2 l){
  if(abs(q.x)>=innerBank)q-=2.*fillLevel*l;
  return vec3(q.x,0.,q.y+focus.y);
}
float mirror(vec2 q,vec2 slant,int i,float height){
  if(abs(q.x)>=innerBank){
    // Specular return from an unbroken air/water interface. The west
    // caustic has its own forward transport while the water moves.
    if(fillLevel<=-waterDepth || (disturbed && q.x<0.))return 0.;
    vec2 wet=q-fillLevel*slant;
    vec3 surfacePoint=vec3(wet.x,fillLevel,wet.y+focus.y);
    // Unfold the incident leg about the actual water level.
    return rimClearance(surfacePoint,slant,i,vec2(height+rimHeight-2.*fillLevel,0.),0.)
      *rimClearance(surfacePoint,-slant,i,vec2(height-rimHeight,0.),0.)
      *waterReflectance(inversesqrt(1.+dot(slant,slant)));
  }
  float r=length(q);
  return edgeCoverage(r-1.2,abs(height)*solarWidth(i,q/max(.00001,r)))*.84;
}
// Integrate the visible fraction of the Sun. Follow each sample back to
// the correct aperture, unfolding its path across the horizontal mirror.
float irradiance(vec3 x,vec3 normal,float s){
  float pixel=pixelVariance(x.x-slope.x*x.y);
  bool passage=x.z>19.;
  if(!passage&&eclipse.x>.999){
    float ray=projection(x,s,1.);
    vec3 incoming=normalize(vec3(pupil.x-x.x,s*pupil.y-x.y,pupil.z-x.z));
    float result=ray*max(0.,dot(incoming,normal));
    if(s>0.) result+=perforations(x,.005)*max(0.,dot(toSun,normal));
    return result;
  }
  if(passage&&s<0.)return 0.;
  vec2 center=passage?slitFoot:focus;
  vec2 q=x.xz-center-s*x.y*slope;
  if(passage){
    if(abs(q.y)<.05&&abs(q.x-pilotCentre)<.17){
      return pinholeAt(x,q,pilotHole(q),3.6-x.y,pilotRadius,.0015)*max(0.,dot(toSun,normal));
    }
    if(abs(q.x)>.8||abs(q.y)>.2)return 0.;
  }else{
    if(opening==0.||abs(q.y)>2.94||abs(q.x)>3.2)return 0.;
    if(s<0.&&(behindScreen(x,slope)||x.x<wallPlane-.03&&q.x< -1.5))return 0.;
  }
  float result=0.;
  for(int i=0;i<32;i++){
    vec2 l=slopes[i];
    vec2 foot=x.xz-s*x.y*l-center;
    vec2 top=foot+(l-slope)*(passage?3.6:15.);
    float shift=s<0.&&abs(foot.x)>=innerBank?2.*fillLevel:0.;
    top-=shift*l;
    float a=passage?rectCoverage(top,slitRadius,3.6-x.y,i):aperture(top,l,i,15.-s*x.y-shift);
    if(a<=0.)continue;
    a*=visible(x,i,s);
    if(s<0.)a*=mirror(foot,l,i,x.y)*visible(incidentFoot(foot,l),i,1.);
    else if(!passage)a*=clearsBank(x,l,i,pixel);
    result+=a*max(0.,dot(normal,normalize(vec3(l.x,s,l.y))));
  }
  return result/32.;
}
float shaft(vec3 x,float s,int i){
  if(eclipse.x>.999) return projection(x,s,0.)+(s>0.?perforations(x,0.):0.);
  vec2 q=x.xz-focus-x.y*s*slopes[i];
  vec2 top=q+15.*(slopes[i]-slope);
  float shift=s<0.&&abs(q.x)>=innerBank?2.*fillLevel:0.;
  float a=aperture(top-shift*slopes[i],slopes[i],i,15.-s*x.y-shift);
  if(a<.001)return 0.;
  if(s<0.){
    a*=mirror(q,slopes[i],i,x.y);
    if(a<.001||behindScreen(x,slopes[i])||(x.x<wallPlane&&q.x< -innerBank))return 0.;
    a*=visible(x,i,s);
    x=incidentFoot(q,slopes[i]);
  }else a*=clearsBank(x,slopes[i],i,0.);
  return a*visible(x,i,1.);
}
float fog(vec3 x){
  vec3 uv=(x+vec3(15.,0.,19.))/vec3(30.,15.,38.);
  if(abs(x.z)>=19.)return 0.;
  vec2 states=texture(cloud,uv).rg;
  return mix(states.x,states.y,cloudBlend);
}
// Extinction is per metre along the ray. Both volumes use the same
// time interpolation. The haze integral is normalized to two hall heights.
${extinction}
${phaseFunction}
float hallPath(vec3 a,vec3 b){
  float wet=0.;
  for(int i=0;i<8;i++)wet+=fog(mix(a,b,(float(i)+.5)/8.));
  return exp(-distance(a,b)*(dry+mist*wet/8.));
}
float sunlightAt(vec3 x,float s){
  if(x.z>19.)return clearPath(max(0.,3.6-x.y)*length(vec2(1.,slope.x)));
  vec3 size=vec3(textureSize(columns,0));
  vec2 foot=x.xz-focus-s*x.y*slope;
  vec3 uv=vec3(.5,x.y/15.,.5);
  uv.xz+=foot/(${columnStep}*size.xz);
  uv.y=(uv.y*(size.y-1.)+.5)/size.y;
  vec4 depths=texture(columns,uv);
  vec2 pair=s>0.?depths.rg:depths.ba;
  float liquid=30.*mix(pair.x,pair.y,cloudBlend);
  return exp(-length(vec2(1.,slope.x))*(dry*max(0.,15.-s*x.y)+mist*liquid));
}
// Chord length inside the sheared rectangular shaft.
float slitHaze(vec3 o,vec3 d,float distanceToSurface){
  vec3 start=o-vec3(.62*o.y+slitFoot.x,1.8,slitFoot.y);
  vec3 dir=d-vec3(.62*d.y,0.,0.);
  vec3 radius=vec3(slitRadius.x+.023,1.8,slitRadius.y+.023);
  vec3 inv=1./mix(dir,vec3(.000001),lessThan(abs(dir),vec3(.000001)));
  vec3 a=(-radius-start)*inv,b=(radius-start)*inv;
  vec3 lo=min(a,b),hi=max(a,b);
  float near=max(0.,max(lo.x,max(lo.y,lo.z)));
  float far=min(distanceToSurface,min(hi.x,min(hi.y,hi.z)));
  if(far<=near)return 0.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float lit=0.;
  for(int i=0;i<20;i++){
    vec3 x=o+d*mix(near,far,(float(i)+jitter)/20.);
    lit+=slit(x)*visible(x,(7*i+int(jitter*32.))%32,1.);
  }
  return .011*lit*(far-near)*hallPath(o,o+d*near);
}
`;
const rays =
  optics +
  `
// Limit the scattering integral to the exact chord through each
// (sheared) cylinder. The camera may also be inside it.
float scatter(vec3 ro,vec3 rd,float len,float s,float jitter){
  vec2 o=ro.xz-focus-s*ro.y*slope, d=rd.xz-s*rd.y*slope;
  float r=wellRadius*min(1.,(1.-eclipse.x)/cos(pitchAngle*.5))+(s>0.?.101:.18);
  if(eclipse.z>0.)r=s>0.?2.73:2.08;

  float a=max(dot(d,d),.000001), t=-dot(o,d)/a;
  vec2 closest=o+t*d;
  float disc=r*r-dot(closest,closest);
  if(disc<0.)return 0.;
  float span=sqrt(disc/a),lo=max(0.,t-span),hi=min(len,t+span);
  if(eclipse.z==0.){
    // Clip the march to the uncovered segment, allowing for the solar limb.
    float limit=edgeZ+(s>0.?.085:.165);
    if(abs(d.y)<.000001 && o.y>limit)return 0.;
    if(d.y>.000001)hi=min(hi,(limit-o.y)/d.y);
    if(d.y<-.000001)lo=max(lo,(limit-o.y)/d.y);
  }
  if(lo>=hi)return 0.;
  float stepSize=(hi-lo)/32.,sum=0.;
  float before=0.;
  for(int i=0;i<8;i++)before+=fog(ro+rd*((float(i)+jitter)*lo/8.));
  float tau=lo*(dry+mist*before/8.);
  for(int i=0;i<32;i++){
    vec3 pos=ro+rd*(lo+(float(i)+jitter)*stepSize);
    float water=fog(pos);
    float variation=noise(pos.xy*1.14+vec2(.51*pos.z,-seconds*.21+.78*pos.z));
    // Droplets supply most of the scattering. The remaining extinction
    // includes absorption; neither the air nor the mirror emits light.
    float droplets=mist*water*(1.+variation*.65);
    float extinction=dry+droplets;
    float albedo=(${dryScattering}+droplets)/extinction;
    float opticalDepth=extinction*stepSize;
    sum+=albedo*shaft(pos,s,(i*7+int(jitter*32.))%32)*sunlightAt(pos,s)*exp(-tau)*(1.-exp(-opticalDepth));
    tau+=opticalDepth;
  }
  // Mixture of isotropic and forward Henyey-Greenstein scattering.
  float cosine=dot(rd,normalize(vec3(.62,s,0.)));
  return sum*(.25*directSun)*dustPhase(cosine);
}
float bathCentre(vec2 r){
  return r.y<0.?${bathX}:${frontBathX};
}
vec4 atmosphere(vec3 ro,vec3 v,float dist,float opened){
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 color=vec3(0.);
  float liquid=0.,steam=0.;
  for(int i=0;i<16;i++){
    vec3 x=ro-v*((float(i)+jitter)*.0625*dist);
    float water=fog(x);
    liquid+=water;
    if(water>.01&&x.y<4.){
      vec2 parcel=x.xy+vec2(.38*x.z,-.24*seconds+.35*x.z);
      float billow=noise(parcel*1.22)+noise(parcel*3.1)*.52;
      float distanceToBath=length(max(abs(abs(x.xz)-vec2(bathCentre(x.xz),8.5))-vec2(x.z<0.?${poolWidth / 2}:${frontWidth / 2},${poolLength / 2}),vec2(0.)));
      steam+=water*exp(-1.4*x.y-1.6*distanceToBath)*max(0.,.78+billow*2.);
    }
  }
  float haze=exp(-dist*(dry+liquid*(mist/16.)));
  color=mix(vec3(.019,.043,.058)*(.18+.82*opened),color,haze);
  float clear=exp(-steam*dist*.004);
  color=mix(vec3(.09,.112,.12)*(.1+.9*opened),color,clear);
  if(opening>0.||eclipse.z>0.)color+=sun*(scatter(ro,-v,dist,1.,jitter)+scatter(ro,-v,dist,-1.,jitter));
  color+=sun*slitHaze(ro,-v,dist);
  return vec4(color,clear*haze);
}
`;

// Continue the air across the open doorway even where the visible surface
// belongs to a different room. The destination colour gets attenuated once.
const pathOrigin = `
vec3 pathOrigin(){
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,(reflectionLevel-ro.y)/(p.y-ro.y));
  if(pass==2)ro=mix(ro,p,(-18.61-ro.z)/(p.z-ro.z));
  if(pass==6)ro=mix(ro,p,clamp(-dot(bendPlane,vec4(ro,1.))/dot(p-ro,bendPlane.xyz),0.,1.));
  if(pass==5){
    ro=mix(ro,p,(${panelX}-ro.x)/(p.x-ro.x));
    ro.x=${panelX};
  }
  if(pass==3)ro=mix(ro,p,max(-ro.y/(p.y-ro.y),(-18.61-ro.z)/(p.z-ro.z)));
  return ro;
}
`;
export const entranceAir =
  rays +
  pathOrigin +
  `
void main(){
  vec3 ro=pathOrigin();
  gl_FragColor=atmosphere(ro,normalize(ro-p),length(ro-p),opening);
}`;

const bedSource = `
uniform sampler2D bed;
// The same transfer from stone to coping and roof, dry or submerged.
// Snell in slope coordinates gives l_water = l * eta/sqrt(1+k*l.l).
// Differentiate that map before propagating the angular footprint.
float waterScale(vec2 l){
  return etaWater*inversesqrt(1.+(1.-etaWater*etaWater)*dot(l,l));
}
mat2 submergedSpread(vec2 l,float h,float scale){
  float k=1.-etaWater*etaWater;
  return h*scale*(mat2(1.)-k/(1.+k*dot(l,l))*outerProduct(l,l));
}
vec3 stoneSun(vec3 hit,vec3 normal,float level,bool wet,float pixel){
  if(abs(hit.z-focus.y)>2.98 || abs(hit.x)>3.30 || opening<=0.)return vec3(0.);
  float h=wet?level-hit.y:0.;
  float y=hit.y+h;
  vec3 energy=vec3(0.);
  for(int i=0;i<32;i++){
    vec2 l=slopes[i];
    float scale=wet?waterScale(l):1.;
    vec3 up=vec3(l.x*scale,1.,l.y*scale);
    vec3 at=hit+h*up;
    mat2 spread=submergedSpread(l,h,scale);
    vec2 gradient=spread[0]+vec2(rimHeight-y,0.);
    float exposed=rimClearance(at,l,i,gradient,pixel);
    if(exposed<=0.)continue;
    vec2 top=at.xz-focus-y*l+15.*(l-slope);
    exposed*=aperture(top,l,i,spread+mat2(15.-y));
    if(exposed<=0.)continue;
    float cosine=inversesqrt(1.+dot(l,l));
    float flux=cosine*max(0.,dot(normal,up))*exposed*visible(at,i,1.);
    if(wet)flux*=1.-waterReflectance(cosine);
    energy+=flux*exp(-absorption*(h*length(up)));
  }
  return energy/32.;
}
// During the return visit each bore selects a small part of the sky.
// Solve the refracted intercept with that bore, including its finite size.
vec3 boreSun(vec3 hit,vec3 normal,float level,float pixel){
  float h=level-hit.y;
  vec2 rel=hit.xz-focus-level*slope;
  vec2 hole=holeCentre(rel+h*waterScale(slope)*slope);
  vec2 offset=hole+focus+15.*slope-hit.xz;
  vec2 l=slope;
  for(int i=0;i<3;i++) l=offset/(15.-level+h*waterScale(l));
  float scale=waterScale(l);
  vec3 up=vec3(l.x*scale,1.,l.y*scale);
  vec3 at=hit+h*up;
  mat2 spread=submergedSpread(l,h,scale);
  vec2 gradient=(spread[0]+vec2(rimHeight-level,0.))*inverse(spread+mat2(15.-level));
  // A uniform circular bore of radius r has variance r²/4 on either axis.
  float width=sqrt(5.*(.25*bore*bore*dot(gradient,gradient)+pixel));
  float exposed=bankWindow(sign(at.x)*(at.x+(rimHeight-level)*l.x),width);
  float c=inversesqrt(1.+dot(l,l));
  return exposed*perforations(at,.005)*c*max(0.,dot(normal,up))*
    (1.-waterReflectance(c))*exp(-absorption*(h*length(up)));
}
// The atlas holds the dispersed return plus the direct caustic only
// when waves fold the beam. A stationary insert cannot change how the
// direct shadow is sampled. All three views of the bed use this sum.
vec3 bedFlux(vec3 hit,vec3 normal,float level,float pixel,float lod){
  if(normal.y<=0.&&normal.x<=0.)return vec3(0.);
  vec3 flux=vec3(0.);
  vec3 entry=vec3(hit.xz+(level-hit.y)*waterScale(slope)*slope,level).xzy;
  if(eclipse.z>0.)return boreSun(hit,normal,level,pixel)*sunlightAt(entry,1.);
  if(opening<=0.)return flux;
  if(hit.x>0.||!disturbed)
    flux=stoneSun(hit,normal,level,true,pixel)*sunlightAt(entry,1.);
  if(hit.x<0.&&(disturbed||silverOpen>0.)){
    vec2 uv=bedUV(normal.y>0.?hit.xz:vec2(-outerBank-hit.y-waterDepth,hit.z));
    if(uv.x>.001&&uv.x<.497&&uv.y>.01&&uv.y<.99)
      flux+=textureLod(bed,uv,lod).rgb;
  }
  return flux;
}
`;
export const solarBed = optics + bedSource;
export const fragmentShader =
  rays +
  bedSource +
  `
${finishes}
vec3 lamp(vec3 at,vec3 nn,vec3 view,float size){
  vec3 l=at-p;
  float d2=dot(l,l);
  vec3 dir=normalize(l);
  float highlight=pow(max(0.,dot(nn,normalize(dir+view))),40.);
  return (max(0.,dot(dir,nn))+.03+highlight*.5)*vec3(size/(size+d2));
}
// Approximate the three extended sources by discs of equal area at
// their illuminated centroids. Both projected cosines must be positive.
// radius2 = illuminated area / pi. Avoid a point singularity close up.
${exchange}

${glass}
// The narrow slit above the approach is a separate, fixed light well.
vec3 slitView(vec2 q,vec3 dir){
  vec2 top=q+.25*(dir.xz/max(.001,dir.y)-slope);
  vec2 edge=abs(top)-slitRadius;
  float hit=max(edge.x,edge.y);
  vec3 lining=vec3(.91,.70,.46)*(.54+.94*exp(-abs(hit)*3.));
  vec3 daylight=vec3(2.85,2.7,2.35)*(.85+.4*dir.y);
  daylight+=sun*75.*solarRadiance(dir,.08);
  return mix(daylight,lining,smoothstep(-.005,.005,hit));
}
uniform sampler2D indirectBed, risingImage;
${diffuserLight}
${patches}
${traveller}
${escapeLight}
${sprayReturn}

// The plane at floor level is an opening into the channel. The air
// segment can end on dry stone before ever touching the free surface.
vec3 lining(vec2 uv, bool floorHit){
  vec2 edges=min(fract(uv*2.),1.-fract(uv*2.))*.5;
  float joint=smoothstep(.001,.0035+length(fwidth(uv))*.56,min(edges.x,edges.y));
  float pores=.24*noise(uv*65.)+.19*noise(uv*3.1);
  // Porous distribution slab above the water supply.
  float pitch=.044;
  float radius=length(fract(uv/pitch)-.5);
  float aa=min(.5,length(fwidth(uv))/pitch);
  float hole=mix(1.-smoothstep(.2-aa,.201+aa,radius),.126,smoothstep(.12,.48,aa));
  return vec3(.128,.126,.118)*(.48+.52*joint)*(1.+pores)*(floorHit?1.-.94*hole:.82);
}
// The same hardware is visible before filling, through the water
// and in the tilted mirror. The split cover slides under the bed.
vec3 glassBank(vec3 base,vec3 light,vec2 xz,float size){
  if(xz.x>0.||xz.y>0.)return strands(base,xz,light,size);
  vec2 q=xz-vec2(${silver.x},${silver.z});
  float blur=clamp(.5*size,.0002,.035);
  vec2 gap=abs(q)-vec2(${silver.half},${silver.length / 2});
  float border=max(gap.x,gap.y);
  if(border<.035+blur){
    float seat=1.-smoothstep(.035-blur,.035+blur,border);
    float cover=1.-smoothstep(-blur,blur,border);
    float seam=abs(q.y)-coverEdge();
    float lip=1.-smoothstep(.009-blur,.009+blur,seam);
    vec3 plate=mix(vec3(.124,.118,.10),vec3(.039,.032,.024),lip);
    vec3 frame=vec3(.054,.046,.033);
    return mix(base,light*mix(frame,plate,cover),seat);
  }
  if(entrancePort(xz)==0.)return strands(base,xz,light,size);
  // A 13 x 32 array of small receivers. Average the mullions over
  // a pixel as the sampling grid becomes coarser than their pitch.
  vec2 pitch=windowSize/vec2(13.,32.);
  vec2 edge=abs(fract((xz-windowCentre+.5*windowSize)/pitch)-.5);
  vec2 w=clamp(.5*size/pitch,.0001,.5);
  vec2 clear=1.-clamp((edge+w-.462)/(2.*w),0.,1.)
    +max(vec2(0.),(edge+w-.538)/(2.*w));
  vec3 ceramic=vec3(.098,.122,.128)*(.26+.74*clear.x*clear.y);
  return light*ceramic;
}
vec3 dryFace(vec3 hit,vec3 normal,vec3 indirect){
  bool bottom=normal.y>.5;
  vec2 uv=bottom?hit.xz:vec2(abs(normal.x)>.5?hit.z:hit.x,hit.y);
  float pixel=pixelVariance(hit.x-hit.y*slope.x);
  float power=stoneSun(hit,normal,hit.y,false,pixel).x;
  // Capillary wetting darkens porous stone just above the waterline.
  float wet=bottom||fillLevel<=-waterDepth?0.:1.-smoothstep(.012,.036,hit.y-fillLevel+.01*noise(uv*31.));
  vec3 material=lining(uv,bottom);
  if(isReturn(hit.xz)){
    vec3 fill=indirect*.48;
    if(bottom){
      float size=length(fwidth(hit.xz));
      vec3 bed=portMaterial(fill,hit.xz,size);
      return strands(bed,hit.xz,fill,size);
    }
    wet=1.-smoothstep(.012,.036,hit.y+waterDepth-waterHeight+.01*noise(uv*31.));
    fill+=emerging(hit,normal,true);
    return material*(1.-.39*wet)*fill;
  }
  vec3 light=.54*indirect+sun*directSun*power*sunlightAt(vec3(hit.x,0.,hit.z),1.);
  if(bottom)return glassBank(material*light,light,hit.xz,length(fwidth(hit.xz)));
  return material*(1.-.39*wet)*light;
}
uniform highp samplerCube aboveBath;
// Reproject a ray that can escape. The room box removes the first
// order of parallax at the walls. Nearby objects use the perspective
// of the entrance pupil at the centre of the silver strip.
const vec3 silverEye=vec3(${silver.x},.02,${silver.z});
vec3 exterior(vec3 surfacePoint,vec3 direction,vec3 fill){
  vec2 time=bankDistances(surfacePoint.xz-middle(0),halfSpan(0),direction.xz);
  if(min(time.x,time.y)*direction.y+surfacePoint.y<rimHeight)
    return fill*vec3(.047,.054,.062);
  vec3 gaps=vec3(15.,15.,19.)-sign(direction)*surfacePoint;
  vec3 t=gaps/max(vec3(1.e-7),abs(direction));
  vec3 hit=surfacePoint+direction*min(t.x,min(t.y,t.z));
  return textureLod(aboveBath,hit-silverEye,.6).rgb;
}
vec3 wetStone(vec3 hit,vec3 inward,vec3 ambient,float footprint){
  bool onBed=inward.y>.5;
  vec2 uv=onBed?hit.xz:vec2(abs(inward.x)>.5?hit.z:hit.x,hit.y);
  vec3 light=ambient*(onBed?.75:.43);
  if(opening>0.){
    light+=textureLod(indirectBed,patchUV(0,hit,inward,waterDepth),0.).rgb;
    light+=sun*directSun*bedFlux(hit,inward,fillLevel,0.,clamp(log2(1.+footprint*104.),.3,2.4));
  }
  vec3 L=lining(uv,onBed)*light;
  return onBed?glassBank(L,light,hit.xz,footprint):L;
}
// Follow the eye ray from the insert. At each encounter with the
// underside, add the external branch (if any) and continue with the
// surviving s and p powers. Stone terminates the specular walk. Its
// outgoing diffuse radiance already includes the wet-surface solve.
vec3 inSilver(vec3 hit,vec3 incoming,vec3 ambient,float footprint){
  vec3 L=vec3(0.),trans=vec3(${silver.reflectance});
  vec2 polar=vec2(.5);
  vec3 d=reflect(incoming,facet);
  for(int j=0;j<6;j++){
    vec2 side=bankDistances(hit.xz-middle(0),halfSpan(0),d.xz);
    float t=min(side.x,side.y);
    vec3 inward=side.x<side.y?vec3(-sign(d.x),0.,0.):vec3(0.,0.,-sign(d.z));
    if(d.y>0.){
      float dt=-hit.y/d.y;
      vec3 wave=vec3(0.,waterLevel,0.);
      if(disturbed&&dt<=t+.07/d.y){
        for(int i=0;i<4;i++){
          wave=elevation(hit.xz+dt*d.xz);
          dt=(wave.y-hit.y)/d.y;
        }
      }
      if(dt<t&&dt>0.){
        hit+=dt*d;
        trans*=exp(-absorption*dt);
        vec3 n=normalize(vec3(wave.x,1.,wave.z));
        float c=dot(d,n);
        vec2 f=fresnelComponents(c,1./etaWater);
        float outPower=dot(polar,1.-f);
        if(outPower>0.){
          vec3 ray=refract(d,-n,1./etaWater);
          L+=outPower*trans*exterior(hit,ray,ambient)/(etaWater*etaWater);
        }
        polar*=f;
        d=reflect(d,n);
        if(dot(polar,vec2(1.))<1.e-6)return L;
        continue;
      }
    }else if(d.y<0.){
      float bottom=-(hit.y+waterDepth)/d.y;
      if(bottom<t){
        inward=vec3(0.,1.,0.);
        t=bottom;
      }
    }
    hit+=t*d;
    trans*=exp(-absorption*t);
    float silver=inward.y*silverAt(hit.xz);
    if(silver<1.) L+=trans*(1.-silver)*dot(polar,vec2(1.))*wetStone(hit,inward,ambient,footprint);
    if(silver<=0.)return L;
    trans*=silver*${silver.reflectance};
    d=reflect(d,facet);
    if(d.y<=0.)return L;
  }
  return L;
}
vec3 underWater(vec2 r,vec3 v,vec3 normal,float wave,vec3 indirect){
  vec3 ray=refract(-v,normal,etaWater);
  vec2 center=vec2(sign(r.x)*bathCentre(r),sign(r.y)*8.5);
  vec2 side=vec2(r.y<0.?${poolWidth / 2}:${frontWidth / 2},${poolLength / 2});
  vec2 range=bankDistances(r-center,side,ray.xz);
  float toFloor=-(waterDepth+wave)/ray.y;
  float dist=min(toFloor,min(range.x,range.y));
  vec3 hit=vec3(r.x,wave,r.y)+ray*dist;
  bool floorHit=toFloor<=dist;
  bool west=ray.x<0.&&range.x<=dist;
  vec2 uv=floorHit?hit.xz:vec2(range.x<range.y?hit.z:hit.x,hit.y);
  vec3 rock=lining(uv,floorHit);
  vec3 light=indirect*(floorHit?.75:.43);
  vec3 attenuation=exp(-absorption*dist);
  vec3 inward=floorHit?vec3(0.,1.,0.):range.x<range.y?
      vec3(-sign(ray.x),0.,0.):vec3(0.,0.,-sign(ray.z));
  int id=isReturn(r)?2:r.x<0.?0:1;
  float height=id==2?waterHeight:waterDepth+fillLevel;
  vec3 exchanged=vec3(0.);
  if(opening>0. && height>.0001 && (r.y<0. || (id==2&&silverOpen>0.)))
     exchanged=textureLod(indirectBed,patchUV(id,hit,inward,height),0.).rgb;
  if(isReturn(r)){
    exchanged*=radianceAtPort()/1024.;
    vec3 L;
    if(floorHit){
      vec3 fill=light*exp(-absorption*waterHeight)+fromPort(hit.xz)+exchanged;
      float size=length(fwidth(hit.xz));
      L=strands(portMaterial(fill,hit.xz,size),hit.xz,fill,size);
    }else{
      L=rock*(light+onBank(hit,inward,waterHeight)+exchanged);
    }
    return etaWater*etaWater*(L*attenuation+(1.-attenuation)*vec3(.042,.083,.086)*indirect);
  }
  float pixel=pixelVariance(hit.x-hit.y*slope.x*waterScale(slope));
  if(r.y<0.&&(floorHit||west)){
    float lod=clamp(log2(1.+length(fwidth(hit.xz))*104.),.3,2.4);
    light+=sun*directSun*bedFlux(hit,inward,fillLevel,pixel,lod);
  }
  light+=exchanged;
  if(floorHit&&r.x<0.&&r.y<0.){
    float size=length(fwidth(hit.xz));
    float silver=silverAt(hit.xz);
    vec3 through=glassBank(rock*light,light,hit.xz,size);
    if(silver>0.)through=mix(through,inSilver(hit,ray,indirect,size),silver);
    light=through;
    rock=vec3(1.);
  }
  // Radiance divided by index squared is conserved along the exit ray.
  return etaWater*etaWater*(rock*light*attenuation+(1.-attenuation)*vec3(.042,.083,.086)*indirect);
}

${waterImage}
${pathOrigin}
void main(){
  int kind=int(surface.w+.5);
  bool liquidSurface=kind==12;
  if(liquidSurface)kind=3;
  bool garment=kind==6||kind==11;
  if(kind==11)kind=1;
  vec3 nn=normalize(n), v=normalize(cameraPosition-p);
  vec3 ro=pathOrigin();
  float dist=length(ro-p);
  vec2 uv=p.xz;
  if(abs(nn.x)>.6)uv=p.zy;
  else if(abs(nn.z)>.6)uv=p.xy;
  if(kind==9||kind==10)uv=materialPoint.zy;
  if(kind==16||kind==1){
    uv=materialPoint.xz;
    if(abs(nn.x)>.6)uv=materialPoint.zy;
    if(abs(nn.z)>.6)uv=materialPoint.xy;
  }
  vec2 tile=vec2(2.,1.25);
  if(kind==3)tile=vec2(1.5);
  vec3 base=surface.rgb;
  float coarse=noise(uv*1.6)*.23+noise(uv*8.)*.14;
  float grit=noise(uv*74.)*.19+coarse;
  bool stone=kind==0||kind==3||kind==5||kind==7||kind==8||kind==10;
  Finish finish=Finish(vec3(1.),0.,.6,0.);
  if(stone){
    float polish=kind==3?.88:kind==8?.52:.16;
    finish=limestone(uv,tile,polish,kind==8?0.:1.);
    // The entrance still shows the board grain and recessed ties of
    // cast concrete. The honed stone inside has no formwork holes.
    if(kind==0&&p.z>=18.96){
      float streak=noise(uv*vec2(83.,1.7))*.16;
      float holes=1.-smoothstep(.013,.023,length(abs(fract(uv/tile)-.5)*tile-vec2(.32,.18)));
      finish.colour*=max(.05,1.+grit*.73+streak)*(1.-.77*holes);
      finish.height+=.001*streak-.004*holes;
    }
  }else if(kind==1||kind==16)finish=bronze(uv);
  base*=finish.colour;
  nn=relief(p,nn,finish.height);
  float floorR=length(p.xz-focus);
  float opened=opening;
  float lunar=eclipse.w;
  float through=opened+.084*lunar+.016*eclipse.z;
  float occ=(.42+.58*smoothstep(0.,1.5,min(15.-abs(p.x),19.-abs(p.z))));
  if(kind==3||kind==8){
    float dz=min(abs(p.z+16.),min(abs(p.z-13.),min(abs(p.z-17.),abs(p.z-9.))));
    occ*=.16+.84*smoothstep(.86,2.25,max(abs(abs(p.x)-10.7),dz));
    occ*=.35+.65*smoothstep(.06,.48,length(p.xz-eye.xz));
  }else occ*=.38+.62*smoothstep(0.,.86,p.y);
  // Cool diffuse skylight from the entry and ventilation slots.
  vec3 light=sky*(.04+.027*opened)*(.75+.25*nn.y);
  // Approximate diffuse return from the sunlit floor and fluted wall.
  vec3 overhead=vec3(9.3,15.,focus.y+floorBounce.x);
  vec3 face=vec3(panelNormal(),0.);
  vec3 fromMirror=vec3(toSun.x,-toSun.y,0.);
  float incidence=dot(face,fromMirror);
  if(incidence<0.)face=-face;
  vec3 highStone=vec3(${pivot.x},${pivot.y},focus.y+floorBounce.y)+.11*face;
  float area2=wellRadius*wellRadius;
  vec3 paving=vec3(0.,0.,focus.y+floorBounce.x);
  float floorLight=directSun*.135*toSun.y*sunlightAt(paving,1.);
  // The receiving area grows as its projected irradiance falls. The
  // edge-on area is limited by the actual width of the stone.
  float panelArea=alignment*1.44*toSun.y/max(.12,abs(incidence));
  float panelLight=directSun*.41*abs(incidence)*.84*sunlightAt(highStone,-1.);
  vec3 bounce=sun*floorLight*exchange(paving,vec3(0.,1.,0.),nn,area2*floorBounce.z);
  bounce+=sun*panelLight*exchange(highStone,face,nn,panelArea);
  bounce+=vec3(2.85,2.7,2.35)*exchange(overhead,vec3(0.,-1.,0.),nn,opened*area2);

  if(eclipse.x>0.&&kind!=9&&kind!=10){
    light+=sun*lunar*(lamp(vec3(-6.48,10.7,-7.5),nn,v,5.)*.26+lamp(vec3(0.,.3,-7.5),nn,v,1.8)*.21);
    light+=sun*eclipse.z*lamp(vec3(0.,.32,-7.5),nn,v,6.)*.053;
  }
  if(analyzerPower>.001&&p.x<13.18&&p.z<17.){
    // Within the stack the white diffuser fills most of the hemisphere.
    // In the hall the three discs instead act as extended
    // sources. Use the same polarizer throughput as the view rays.
    vec3 fill=vec3(0.);
    if(p.x>analyzer-.08){
      vec3 patchCentre=vec3(13.18,clamp(p.y,.62,5.18),clamp(p.z,-4.7,4.7));
      float side=max(0.,dot(nn,normalize(patchCentre-p)));
      float back=max(0.,-nn.x);
      float edge=smoothstep(0.,.75,5.7-abs(p.z))*smoothstep(-.4,.15,5.72-p.y);
      fill=vec3(.11+.83*side-.09*back)*edge;
    }else{
      for(int k=-1;k<=1;k++){
        vec3 disc=vec3(12.78,2.9,3.6*float(k));
        float coupling=exchange(disc,vec3(-1.,0.,0.),nn,2.66);
        fill+=coupling*(k==1?vec3(.33,.35,.30):vec3(.084,.082,.08));
      }
    }
    light+=smoothstep(0.,1.,analyzerPower)*2.65*vec3(1.,.89,.72)*fill;
  }
  if(garment){
    // Warm floor return seen in the north mirror by the visitor's
    // mask. Only the part projected inside the circular glass contributes.
    vec3 other=vec3(0.,.86,-29.72);
    vec3 d=other-p;
    vec2 hit=p.xy+d.xy*(-18.61-p.z)/min(-.01,d.z);
    float facing=1.-smoothstep(2.65,4.1,distance(hit,vec2(-10.56,3.8)));
    float wallFill=1./(1.+.096*dot(p.xz-vec2(-10.56,-18.61),p.xz-vec2(-10.56,-18.61)));
    float arc=clamp(dot(nn,normalize(d)),0.,1.);
    light+=sky*.048*(.63+.37*nn.y);
    light+=vec3(1.,.817,.62)*(.12+.88*through)*
      (.205*facing*arc+.099*wallFill*(.25+.75*arc));
    if(kind==6){
      float sheen=pow(max(0.,1.-dot(nn,v)),3.);
      base*=1.+.08*noise(materialPoint.xy*471.);
      if(base.r<.52)base+=sheen*.11;
    }
  }
  // Diffuse return from the passage reaches the first rows of stone
  // through the open doorway, with its width set by the moving leaves.
  if(p.z<19.&&gate>0.){
    float reach=gate+.32*max(0.,19.-p.z);
    light+=sun*lamp(vec3(-.25,1.7,19.5),nn,v,7.)*gate*.52*
      (1.-smoothstep(.65*reach,1.35*reach,abs(p.x)));
  }
  // Corners occlude ambient light. The wall receiving the daylight
  // must not occlude its own view of the aperture and the lit floor.
  light=light*occ+bounce;
  if(!liquidSurface&&p.z>=-3.72&&p.z<=19.&&abs(p.x)<14.99&&p.y>.02)
    light+=emerging(p,nn,false);
  // A fixed slit through the roof sieves the same sunlight into the passage.
  if(p.z>18.99){
    float contact=smoothstep(.02,.42,min(2.54-abs(p.x),3.64-p.y));
    light=sky*.042+sun*lamp(vec3(-.84,.26,21.32),nn,v,.9)*1.5;
    light+=sky*lamp(vec3(1.39,3.57,21.32),nn,v,1.4)*.83;
    light*=.31+.69*contact;
    if(kind==3){
      float wet=smoothstep(-.095,.06,noise(p.xz*vec2(2.2,5.1))*.28+coarse);
      base*=.88-.49*wet;
      grit*=1.8-1.6*wet;
    }
  }
  float direct=irradiance(p,nn,1.);
  // Both faces sample the incident field at the front of the etched
  // plate. A single projected caustic supplies reflection and transmission.
  bool ground=kind==18;
  vec3 hit=ground?vec3(wallPlane,p.yz):p;
  vec3 incomingFace=ground?vec3(1.,0.,0.):nn;
  float returned=irradiance(hit,incomingFace,-1.);
  if(disturbed&&opening>0.&&abs(hit.x-wallPlane)<.29&&incomingFace.x>.3&&abs(p.z-focus.y)<4.8){
    // Project the bundle to the depth of the fluted face. Its small
    // relief is resolved with the direction of the central ray.
    vec2 uv=wallUV(vec2(hit.z,hit.y+(hit.x-wallPlane)/.62));
    if(uv.y>0.&&uv.y<1.)
      returned+=textureLod(bed,uv,1.1).r*max(0.,dot(incomingFace,vec3(1.,-1./.62,0.)));
  }
  // Absorption and scattering act over both segments of the reflected path.
  vec3 indirect=light;
  if(direct>0.)direct*=sunlightAt(p,1.);
  if(returned>0.)returned*=sunlightAt(hit,-1.);
  if(ground){
    returned*=nn.x>0.?${groundGlass.reflectance}:${groundGlass.transmission};
    light*=.17;
    base*=.98+.046*noise(p.zy*165.);
  }
  light+=sun*directSun*(direct+returned);
  light+=releaseAt(p,nn,garment);
  vec3 color=base*light;
  if(garment){
    vec3 reflected=reflect(-v,nn);
    vec3 image=normalize(vec3(0.,1.4,-29.72)-p);
    float accent=pow(max(0.,dot(image,reflected)),17.);
    float grazing=pow(max(0.,1.-dot(v,nn)),4.);
    color+=sun*through*(kind==1?base*.36:vec3(.014))*(accent+.21*grazing);
  }
  if((stone||kind==1)&&direct>0.){
    float f0=kind==1?.51:.039;
    float r=glossLobe(nn,v,toSun,finish.roughness);
    color+=mix(vec3(1.),base,float(kind==1))*f0*r*direct*sun*5.2;
  }
  vec2 screen=(projectionMatrix*viewMatrix*vec4(p,1.)).xy;
  screen=.5+.5*screen/(-(viewMatrix*vec4(p,1.)).z);
  screen.x=1.-screen.x;
  if(kind==3){
    float mirror=1.-step(1.2,floorR);
    float fresnel=.037+.26*pow(1.-abs(v.y),5.);
    vec2 shift=(nn.xz*.19+vec2(grit*.005,grit*.011))*(1.-mirror);
    float mip=(1.-mirror)*clamp(2.+5.*(finish.roughness-.34),0.,4.);
    vec3 refl=textureLod(reflectedFloor,screen+shift,mip).rgb;
    fresnel*=1.-.86*finish.grout;
    if(p.z>19.)refl=min(refl,vec3(.29,.215,.142));
    if(!liquidSurface&&pass==0&&ro.x>analyzer&&floorR>1.28)refl*=outwardReflection(p,v,etaStone);
    color=mix(color,refl,fresnel);
    if(floorR<1.28){
      float edgeAA=max(.0004,.6*fwidth(floorR));
      float rim=smoothstep(1.2-edgeAA,1.2+edgeAA,floorR);
      vec3 gasket=vec3(.014,.019,.018)*light;
      color=mix(mix(refl*.84,gasket,rim),color,smoothstep(1.211-edgeAA,1.211+edgeAA,floorR));
    }
    if(!liquidSurface&&abs(p.z)<2.6&&abs(p.x+4.25)<.8&&nn.y>.68)
      color=crossingView(color,p,v,textureLod(reflectedFloor,screen,.5).rgb,indirect);
    if(liquidSurface){
      vec2 r=p.xz;
      float level=isReturn(r)?waterHeight-waterDepth:fillLevel;
      vec3 wave=elevation(r);
      vec3 normal=normalize(vec3(wave.x,1.,wave.z));

      vec2 centre=vec2(sign(r.x)*bathCentre(r),sign(r.y)*8.5);
      vec2 halfSize=vec2(r.y<0.?${poolWidth / 2}:${frontWidth / 2},${poolLength / 2});
      vec2 times=bankDistances(r-centre,halfSize,-v.xz);
      float sideT=min(times.x,times.y);
      float surfaceT=-level/max(.00001,v.y);
      if(sideT<surfaceT){
        vec3 wallNormal=times.x<times.y?vec3(sign(v.x),0.,0.):vec3(0.,0.,sign(v.z));
        color=dryFace(p-sideT*v,wallNormal,indirect);
      }else if(level<=-waterDepth){
        color=dryFace(p-surfaceT*v,vec3(0.,1.,0.),indirect);
      }else{
        vec3 at=p-surfaceT*v;
        vec3 ray=reflect(-v,normal);
        vec2 rim=bankDistances(at.xz-centre,halfSize,ray.xz);
        float sideDist=min(rim.x,rim.y);
        vec3 water;
        if(sideDist*ray.y+at.y<rimHeight){
          vec3 wallNormal=rim.x<rim.y?vec3(-sign(ray.x),0.,0.):vec3(0.,0.,-sign(ray.z));
          water=dryFace(at+ray*sideDist,wallNormal,indirect);
        }else if(level<0.&&pass==0)water=textureLod(risingImage,screen,.62).rgb;
        else water=waterImage(at,ray,screen,vec3(0.),vec3(15.,15.,19.));
        float fresnelWater=waterReflectance(abs(dot(v,normal)));
        vec3 reflected=vec3(fresnelWater);
        if(pass==0&&ro.x>analyzer)reflected*=outwardReflection(at,v,etaWater);
        color=underWater(at.xz,v,normal,at.y,indirect)*(1.-fresnelWater)+water*reflected;
      }
    }
  }
  if(kind==4)color=texture2D(reflectedWall,screen).rgb*.88;
  if(kind==1){
    vec3 dir=reflect(-v,nn);
    vec3 spec=normalize(overhead-p);
    float sheen=glossLobe(nn,v,spec,finish.roughness+.14);
    float returnGloss=glossLobe(nn,v,normalize(highStone-p),.53);
    vec3 skyGlint=sky*(.04+.027*opened)*pow(1.-min(1.,abs(dot(v,nn))),3.);
    if(analyzerPower>.001&&dir.x>.001&&p.x<13.18&&p.x>6.){
      // A warm grazing reflection on the load shoes and the frame.
      vec3 at=p+dir*((13.18-p.x)/dir.x);
      vec3 unused;
      if(abs(at.z)<5.36&&abs(at.y-2.9)<2.78)
        color+=base*vec3(1.,.89,.72)*transmission(p,at,unused)*analyzerPower*.76;
    }
    color+=base*(skyGlint+(.042*pow(max(0.,dot(dir,spec)),12.)+.17*sheen)*through+
      sun*.085*returnGloss*panelArea*panelLight);
  }
  if(kind==7){
    vec2 q=p.xz-slitFoot-3.6*slope;
    if(slit(p)>.5)color=slitView(q,-v);
    if(abs(q.x-pilotCentre)<.17&&abs(q.y)<.1){
      float aa=max(.0004,.5*length(fwidth(q)));
      color+=sun*(2.+64.*solarRadiance(-v,.08))*
        (1.-smoothstep(pilotRadius-aa,pilotRadius+aa,distance(q,pilotHole(q))))*min(1.,pilotRadius/aa);
    }
  }
  if(kind==2){
    color=base*smoothstep(0.,1.,analyzerPower);
      // A ground diffuser on edge-supported panels. Light spreads
      // between the flutes and falls off near their opaque gaskets.
      float seam=abs(fract((p.z+1.8)/1.8)-.5)*1.8;
      float joint=1.-smoothstep(.006,.011+fwidth(p.z),seam);
      float falloff=smoothstep(0.,.5,min(2.8-abs(p.y-2.9),5.4-abs(p.z)));
      float rolloff=.66+.34*falloff;
      float flutes=.88+.12*cos(3.14159*p.z/.225);
      float grain=.009*noise(p.zy*157.)+.03*noise(p.zy*9.);
      color*=(2.91*rolloff*flutes+grain)*(1.-.91*joint);
  }
  if(kind==17){
    // Screw phase is fixed in the rotating shaft's own frame. Suppress
    // subpixel grooves at long distances, without stopping the shaft.
    float turn=atan(materialPoint.y,materialPoint.x)/6.2831853;
    float phase=materialPoint.z/${well.lead}-turn;
    float fine=1.-smoothstep(.18,.57,fwidth(phase));
    color*=.73+.27*cos(6.2831853*phase)*fine;
  }
  if(kind==13){
    // Sky-lit skew reveal. The interior sees more sky near the top.
    float y=clamp((p.y-15.)/${well.rise},0.,1.);
    color=base*vec3(.87,.84,.77)*(.67+1.35*y)*(.98+grit*.32);
  }
  if(kind==14)color=vec3(2.85,2.7,2.35)*(.85-.4*v.y)+sun*75.*solarRadiance(-v,.08);
  if(kind==15||kind==19){
    vec2 q=p.xz-focus-15.*slope;
    float r=length(q);
    float stop=wellRadius*(1.-eclipse.x+eclipse.z);
    if(kind==15)color=bladeMetal(q,stop);
    else{
      vec2 hole=holeCentre(q);
      float local=distance(q,hole);
      float aa=max(.0004,.5*length(fwidth(q)));
      color=vec3(.014,.011,.008)*(.63+.21*cos(r*43.)+.21*noise(p.xz*87.));
      if(local<.031)color=vec3(.027,.017,.007);
      color+=sun*(1.1+70.*solarRadiance(-v,.08))*(1.-smoothstep(bore-aa,bore+aa,local))*min(1.,bore/aa);
      float axis=length(vec2(q.x*.85,q.y));
      if(axis<.48)color=vec3(.082,.054,.024)*(.17+.5*abs(cos(axis*52.)));
      if(axis<.22)color=vec3(.004,.006,.007);
      if(axis<.053){
        vec2 sunPoint=vec2(dot(-v,across),-v.z)/(field*max(.001,dot(-v,toSun)));
        color=vec3(.039,.066,.082)+eclipse.w*sun*(.24+86.*solarDisc(sunPoint,.055));
      }
    }
  }
  vec4 path=atmosphere(ro,v,dist,through);
  vec3 front;
  vec3 passed=transmission(ro,p,front);
  // From within the stack, the sunlit mist is beyond the sheet too.
  vec3 air=path.rgb;
  if(front.x>0.&&ro.x>analyzer)air*=passed;
  color=color*passed*path.a+air;
  if(pass==0&&front.x>0.){
    // Single-layer antireflection coating on the analyzer cover.
    vec3 f=coating(abs(v.x));
    float atten=hallPath(ro,front);
    vec3 ghost=texture2D(reflectedGlass,screen).rgb*atten;
    color=mix(color,ghost+(ro.x<analyzer?air:vec3(0.)),f);
  }
  gl_FragColor=vec4(color,1.);
}`;

// Share aperture and shadow tests with the room. Dust moves in world space,
// including when viewed from behind either mirror.
export const dustVertex = `
  uniform float seconds;
  uniform float pixelHeight;
  centroid varying vec3 p;
  varying float intensity;
  void main(){
    float phase=position.x*23.+position.z*137.;
    p=position;
    p.y=mod(p.y-seconds*(.025+.015*cos(phase)),p.z>19.?3.6:15.);
    p.x+=.22*sin(seconds*.41+phase);
    p.z+=.16*cos(seconds*.37+p.y+phase);
    vec4 eyeSpace=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eyeSpace;
    float size=pixelHeight*(.009+.005*sin(phase))/max(.05,-eyeSpace.z);
    gl_PointSize=clamp(size+1.3,1.5,8.);
    intensity=min(1.,size)*smoothstep(.1,.8,-eyeSpace.z)*(.5+.45*sin(phase));
  }`;
export const dustFragment =
  optics +
  `
  varying float intensity;
  void main(){
    float a=0.;
    for(int i=0;i<32;i+=4){
      a+=(shaft(p,1.,i)+slit(p)*visible(p,i,1.))*sunlightAt(p,1.)+shaft(p,-1.,i)*sunlightAt(p,-1.);
    }
    a*=.125*hallPath(cameraPosition,p);
    float edge=max(0.,1.-2.*length(gl_PointCoord-.5));
    gl_FragColor=vec4(sun*2.15,edge*edge*intensity*a);
  }`;
