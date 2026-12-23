import { DataTexture, RGBAFormat, FloatType } from 'three';
import { high, low, spectralIntegral } from './grating.ts';

// Integrate the same daylight and colour matching functions as the roof
// grating. The common kernel is sin²(pi * optical path difference / lambda).
// A stress retarder uses it directly. The clear film uses its harmonics.
export const spacing = 3;
export const intervals = 2048;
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
export const sheetSpacing = 1.46;
// Quarter-wave layer for green light, on the outside of the cover glass.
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
vec3 transmission(vec3 from,vec3 to,out vec3 front){
  front=vec3(0.);
  if(max(from.x,to.x)<analyzer||min(from.x,to.x)>analyzer+sheetSpacing||abs(to.x-from.x)<.001)return vec3(1.);
  vec3 ray=(to-from)/(to.x-from.x);
  float count=0.;
  for(int j=0;j<2;j++){
    float plane=analyzer+float(j)*sheetSpacing;
    if((plane-to.x)*(plane-from.x)>=0.)continue;
    vec3 hit=from+(plane-from.x)*ray;
    if(abs(hit.z)<5.4&&abs(hit.y-2.9)<2.82){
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
  vec2 axis=projected(vec2(cos(phaseAxis),sin(phaseAxis)),lateral,cosine);
  float turned=2.*dot(a,axis)*dot(b,axis)-parallel;
  float retardation=(414.+panel*116.)*delta/cosine;
  vec3 intensity=mix(vec3(parallel*parallel),vec3(turned*turned),fringe(retardation));
  return .00045+.35*max(intensity,vec3(0.));
}
`;
