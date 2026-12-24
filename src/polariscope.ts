import { moon } from './eclipse.ts';
import { frontBathX, frontWidth, bathX, bathZ, poolLength, poolWidth } from './wake.ts';
import { DataTexture, RGBAFormat, FloatType } from 'three';
import { high, low, spectralIntegral } from './grating.ts';

// Integrate the same daylight and colour matching functions as the roof
// grating. The common kernel is sin²(pi * optical path difference / lambda).
// A stress retarder uses it directly. The clear film uses its harmonics.
export const spacing = 2;
export const intervals = 3072;
export function retardance() {
  const data = new Float32Array(4 * (intervals + 1));
  const daylight = spectralIntegral();
  for (let i = 0; i < high - low; i++) {
    const r = daylight[4 * i + 4]! - daylight[4 * i]!;
    const g = daylight[4 * i + 5]! - daylight[4 * i + 1]!;
    const b = daylight[4 * i + 6]! - daylight[4 * i + 2]!;
    const phase = (2 * Math.PI * spacing) / (low + i + 0.5);
    // Recurrence for cos(j * phase) with a 1 nm sampling interval.
    const twice = 2 * Math.cos(phase);
    let before = 1,
      now = twice / 2;
    for (let j = 1; j <= intervals; j++) {
      const sin2 = (1 - now) / 2;
      data[4 * j]! += sin2 * r;
      data[4 * j + 1]! += sin2 * g;
      data[4 * j + 2]! += sin2 * b;
      const after = twice * now - before;
      before = now;
      now = after;
    }
  }
  return data;
}
export function delayTable() {
  const table = new DataTexture(retardance(), intervals + 1, 1, RGBAFormat, FloatType);
  table.needsUpdate = true;
  return table;
}

// Rotation about +x, in radians. A turn of the diametral load through
// 45 degrees takes a bright central band through its extinction position.
export const loadStep = Math.PI / 4;
export const panelX = 11.55;
// Overhang the diffuser so the return walk still sees both sheets.
// At the aisle entrances the unfiltered side view remains accessible.
export const frontExtent = 5.84;
export const backExtent = 5.4;
export const sheetSpacing = 1.46;
// Half-wave layer for green light, on the outside of the cover glass.
export const foilDelay = 275;
export const foilDisc = { y: 2.57, z: 3.7, radius: 1.24 };
export const film = { index: 1.38, glass: 1.52, thickness: 100 };
export const glass = `
uniform highp sampler2D delay;
uniform sampler2D reflectedGlass;
const float analyzer=${panelX},sheetSpacing=${sheetSpacing};
vec3 fringe(float distanceNm){
  float t=min(${intervals}.,distanceNm/${spacing}.);
  int j=min(${intervals - 1},int(t));
  vec3 colour=mix(texelFetch(delay,ivec2(j,0),0).rgb,texelFetch(delay,ivec2(j+1,0),0).rgb,t-float(j));
  return mix(colour,vec3(.5),smoothstep(${intervals * 0.86},${intervals}.,t));
}
// Real Fresnel amplitudes at each interface. Average the Airy reflectance
// in the spectrum domain before combining s and p. Here |a*b| < .09.
vec3 stack(float a,float b,float distanceNm){
  float k=-a*b,c=k;
  vec3 sum=vec3(1.);
  for(int j=1;j<=5;j++){
    sum+=2.*c*(1.-2.*fringe(distanceNm*float(j)));
    c*=k;
  }
  return 1.-(1.-a*a)*(1.-b*b)*sum/(1.-k*k);
}
vec3 coating(float cosine){
  float n=${film.index},w=${film.glass};
  float c=clamp(cosine,.0,1.),s2=1.-c*c;
  float f=sqrt(n*n-s2),g=sqrt(w*w-s2);
  float path=2.*f*${film.thickness}.;
  vec3 rs=stack((c-f)/(c+f),(f-g)/(f+g),path);
  f/=n*n;g/=w*w;
  vec3 rp=stack((c-f)/(c+f),(f-g)/(f+g),path);
  return clamp((rs+rp)*.5,0.,1.);
}
// Deviatoric stress (sigma_zz - sigma_yy, 2 tau_zy) of a diametral point load.
// The hydrostatic term cancels. Average a small patch at each contact.
vec2 loadAt(vec2 r){
  float d2=max(dot(r,r),.0025);
  return abs(r.y)*vec2(r.x*r.x-r.y*r.y,2.*r.x*r.y)/(d2*d2);
}
mat2 rotateBasis(float a){
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
// Resolve the sheet and polymer axes in the plane normal to the
// refracted ray, using the shortest rotation from the surface normal.
vec2 projected(vec2 a,vec2 lateral,float cosine){
  return normalize(a-lateral*dot(a,lateral)/(1.+cosine));
}
// The outside bays carry half-wave foils after the exit polarizer.
// They change the polarization, leaving the direct intensity unchanged.
// In the pond image the water itself selects the s and p components.
// Work in the same transverse basis on both sides of the glass.
const vec2 analyzerAxis=vec2(.70710678);
float foilAxis(vec3 hit){
  if(hit.z< -1.8)return 1.178097245;
  if(hit.z<1.8)return .785398163;
  // Laminate the southern foil in two orientations. The same lunar
  // silhouette used by the roof is cut in the film. There is no
  // absorptive ink. Unanalyzed transmission is unchanged everywhere.
  vec2 q=vec2(hit.y-${foilDisc.y},hit.z-${foilDisc.z})/${foilDisc.radius};
  float edge=max(length(q)-1.,${moon.radius}-length(q-vec2(${moon.u},${moon.v})));
  return mix(.392699082,1.178097245,smoothstep(-.009,.009,edge));
}
// Weakly birefringent uniaxial film, optic axis in the surface.
// The phase lag per unit path falls as sin²(angle to the optic axis).
float filmPath(vec2 u,float c,vec2 axis){
  float along=dot(u,axis);
  return ${foilDelay}.*(1.-along*along)/c;
}
vec2 reflectedSplit(vec3 d,vec3 hit,out float lag){
  vec2 u=d.zy/1.5;
  float c=sqrt(1.-dot(u,u));
  vec2 a=projected(analyzerAxis,u,c);
  vec3 s=normalize(vec3(-d.z,0.,d.x));
  vec2 transverse=s.zy-d.zy*s.x/(1.+d.x);
  float parallel=dot(a,transverse);
  float angle=foilAxis(hit);
  vec2 axis=vec2(cos(angle),sin(angle));
  lag=filmPath(u,c,axis);
  vec2 optic=projected(axis,u,c);
  float turned=2.*dot(a,optic)*dot(transverse,optic)-parallel;
  return vec2(parallel*parallel,turned*turned);
}
// Integral of sin²(A) sin²(B) under the daylight spectrum. Multiplying
// the two already-converted RGB colours would lose spectral correlations.
vec3 crossedDelay(float a,float b,vec3 fa,vec3 fb){
  return .5*(fa+fb)-.25*(fringe(a+b)+fringe(abs(a-b)));
}
bool inPond(vec3 q){
  float x=q.z>0.?${frontBathX}:${bathX};
  return abs(abs(q.x)-x)<(q.z>0.?${frontWidth / 2}:${poolWidth / 2}) && abs(abs(q.z)-${-1 * bathZ})<${poolLength / 2};
}
vec3 analyzedReflection(vec3 d,vec3 hit,vec3 intensity,vec2 terms,float path,float eta){
  float lag;
  vec2 split=reflectedSplit(d,hit,lag);
  vec3 s=intensity*split.x;
  vec3 plate=fringe(lag);
  vec3 crossTerm=crossedDelay(path,lag,fringe(path),plate);
  s+=(split.y-split.x)*(terms.x*plate+terms.y*crossTerm);
  vec2 f=fresnelComponents(abs(d.y),eta);
  // The receiving surface applies the unpolarized coefficient.
  return (intensity*f.y+s*(f.x-f.y))/max(.00001,.5*(f.x+f.y));
}
// Effective index of the polished stone, from its normal F0 of .037.
// Keep the rough stone lobe, correcting only its polarization ratio.
const float etaStone=1./1.477;
vec3 outwardReflection(vec3 at,vec3 v,float eta){
  if(v.x<=0.||at.x>=analyzer)return vec3(1.);
  vec3 front=at+v*((analyzer-at.x)/v.x);
  if(abs(front.z)>=${frontExtent}||abs(front.y-2.9)>=2.82)return vec3(1.);
  float lag;
  vec2 split=reflectedSplit(v,front,lag);
  vec3 s=mix(vec3(split.x),vec3(split.y),fringe(lag));
  vec2 r=fresnelComponents(abs(v.y),eta);
  return mix(vec3(r.y),vec3(r.x),s)/(.5*(r.x+r.y));
}
vec3 transmission(vec3 from,vec3 to,out vec3 front){
  front=vec3(0.);
  if(max(from.x,to.x)<analyzer||min(from.x,to.x)>analyzer+sheetSpacing||abs(to.x-from.x)<.001)return vec3(1.);
  vec3 ray=(to-from)/(to.x-from.x);
  float count=0.;
  for(int j=0;j<2;j++){
    float plane=analyzer+float(j)*sheetSpacing;
    if((plane-to.x)*(plane-from.x)>=0.)continue;
    vec3 hit=from+(plane-from.x)*ray;
    if(abs(hit.z)<(j==0?${frontExtent}:${backExtent})&&abs(hit.y-2.9)<2.82){
      if(j==0)front=hit;
      count++;
    }
  }
  if(count<.5)return vec3(1.);
  if(count<1.5)return vec3(.42);
  vec2 lateral=normalize(ray).zy/1.5;
  float cosine=sqrt(1.-dot(lateral,lateral));
  vec2 a=projected(normalize(vec2(1.,1.)),lateral,cosine);
  vec2 b=projected(normalize(vec2(-1.,1.)),lateral,cosine);
  float parallel=dot(a,b);
  vec3 hit=from+(12.78-from.x)*ray;
  float panel=floor(hit.z/3.6+.5);
  float angle=panel*${loadStep};
  vec2 q=rotateBasis(angle)*vec2(hit.z-panel*3.6,hit.y-2.9)/1.63;
  if(length(q)>1.||abs(panel)>1.)return vec3(.00045+.35*parallel*parallel);
  vec2 stress=loadAt(q-vec2(0.,1.))+loadAt(q+vec2(0.,1.));
  float delta=length(stress);
  float phaseAxis=.5*atan(stress.y,stress.x)-angle;
  if(panel>.5)phaseAxis=0.;
  vec2 axis=projected(vec2(cos(phaseAxis),sin(phaseAxis)),lateral,cosine);
  float turned=2.*dot(a,axis)*dot(b,axis)-parallel;
  float retardation=panel>.5?filmPath(lateral,cosine,vec2(1.,0.)):(414.+panel*116.)*delta/cosine;
  vec2 terms=vec2(parallel*parallel,turned*turned-parallel*parallel);
  vec3 intensity=terms.x+terms.y*fringe(retardation);
  if(pass==1&&abs(from.y)<.001&&front.x>0.&&from.x<analyzer&&length(from.xz-focus)>1.2)
    intensity=analyzedReflection(normalize(ray),front,intensity,terms,retardation,inPond(from)?etaWater:etaStone);
  return .00045+.35*max(intensity,vec3(0.));
}
`;

// A level contact holds the relay while the inlet is open. Leave the
// full walk back to the reflecting pool even when the panel called for water.
export function panelRelay() {
  let remaining = 0;
  return (dt: number, atPanel: boolean, full: boolean) => {
    const click = atPanel && remaining === 0;
    if (atPanel) remaining = 24;
    else if (full) remaining = Math.max(0, remaining - dt);
    return { click, on: remaining > 0 };
  };
}
