import { galleryAir } from './transport.ts';
import { roof } from './grating.ts';
import { tilt } from './sun.ts';
import { Vector3 } from 'three';
import { fold, bend, toRain, foldNormal } from './crossing.ts';
import { bins, angularLimit } from './bow.ts';

const vector = (v: Vector3) =>
  'vec3(' +
  v
    .toArray()
    .map((x) => x.toFixed(9))
    .join(',') +
  ')';

// The folded order is common to the water surface, both rooms and the
// mist in the passage. Unfold the point to test the original roof slit.
export const foldLight = `
uniform float lift;
uniform vec4 footprint;
uniform vec2 slopes[32];
${galleryAir}
const vec3 turn=${vector(bend)};
const vec3 mirrorNormal=${vector(foldNormal)};
const vec3 sunlightIntoRain=${vector(toRain)};
const float shutterX=${fold.shutterX};
const float halfMirror=${fold.halfLength.toFixed(3)};
const vec3 daylightColour=vec3(1.,.839,.66);
float aboveMirror(vec3 q){
  return dot(q-turn,mirrorNormal);
}
// A point on the skew plate is described by the ray's intercept
// on the horizontal plane through its centre.
bool onPlate(vec3 point){
  vec3 r=point-turn;
  return abs(r.z)<halfMirror && abs(r.x-${tilt}*r.y)<${fold.halfWidth};
}
float clippedByMirror(vec3 q){
  float side=aboveMirror(q);
  if(side>-.0005||abs(q.z-turn.z)>halfMirror+.09)return 1.;
  float lit=0.;
  for(int i=0;i<32;i++){
    vec3 up=vec3(slopes[i].x,1.,slopes[i].y);
    lit+=float(!onPlate(q-up*(side/dot(up,mirrorNormal))));
  }
  return lit/32.;
}
// Trace a sample of the actual eclipsed disc backwards through the
// moving leaf, silver and roof aperture. The blade is 24 cm thick.
float foldedRay(vec3 q,int i){
  vec3 up=vec3(slopes[i].x,1.,slopes[i].y);
  vec3 back=reflect(up,mirrorNormal);
  if(q.x<shutterX+.119){
    float gateY=q.y+(shutterX-q.x)*back.y/back.x;
    if(gateY+.12*abs(back.y/back.x)>=lift)return 0.;
  }
  vec3 point=q-back*(aboveMirror(q)/dot(back,mirrorNormal));
  if(!onPlate(point))return 0.;
  vec3 skyPoint=point+up*(${roof.y}.-point.y);
  if(abs(skyPoint.x-${roof.x}.)>${roof.width / 2}||abs(skyPoint.z-(${roof.z}))>${roof.length / 2}.)return 0.;
  return 1.;
}
float mirrorPath(vec3 q){
  vec3 at=q-sunlightIntoRain*(aboveMirror(q)/dot(sunlightIntoRain,mirrorNormal));
  vec3 roofPoint=at+vec3(${tilt},1.,0.)*(${roof.y}.-at.y);
  return .91*galleryPath(roofPoint,at)*galleryPath(at,q);
}
float linkLight(vec3 q){
  if(aboveMirror(q)<-.0002 || abs(q.y-turn.y)>1.34)return 0.;
  float through=0.;
  for(int i=0;i<32;i++)through+=foldedRay(q,i);
  return through>0.?through/32.*mirrorPath(q):0.;
}
float acrossRain(vec3 q){
  if(q.z<=sheetZ)return 1.;
  vec3 pane=q+sunlightIntoRain*((sheetZ-q.z)/sunlightIntoRain.z);
  return sheetPass(onSheet(pane,sunlightIntoRain).xy,sunlightIntoRain.z);
}

// Slab clipping in coordinates attached to the outgoing ray. It works
// even when the eye is inside the shaft, or just below it in the throat.
vec2 crossSection(float a,float b,float w){
  float r=1./(abs(b)<.00001?.00001:b);
  return -a*r+vec2(-1.,1.)*abs(r)*w;
}
vec3 sharedAir(vec3 eyePos,vec3 dir,float stopAt){
  if(stopAt<.01 || min(eyePos.z,eyePos.z+stopAt*dir.z)>-33. ||
     max(eyePos.z,eyePos.z+stopAt*dir.z)<-52.)return vec3(0.);
  vec3 a=eyePos-turn;
  vec2 x=crossSection(a.x+16.,dir.x,17.35);
  vec2 y=crossSection(a.y,dir.y,1.29);
  vec2 z=crossSection(a.z+${fold.slope}*a.x,dir.z+${fold.slope}*dir.x,1.47);
  float nearClip=max(0.,max(x.x,max(y.x,z.x)));
  float farClip=min(stopAt,min(x.y,min(y.y,z.y)));
  if(farClip<=nearClip)return vec3(0.);
  float sum=0.,stride=(farClip-nearClip)/24.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<24;i++){
    float s=nearClip+(float(i)+jitter)*stride;
    vec3 sampleAt=eyePos+s*dir;
    if(aboveMirror(sampleAt)<0.)continue;
    // Stratify the angular samples along the visible path.
    int j=(i*13)%32;
    float intensity=.5*(foldedRay(sampleAt,j)+foldedRay(sampleAt,(j+16)%32));
    if(intensity<=0.)continue;
    float local=.54+condensed(sampleAt);
    sum+=intensity*local*acrossRain(sampleAt)*mirrorPath(sampleAt)*galleryPath(eyePos,sampleAt);
  }
  float forward=max(0.,dot(-dir,sunlightIntoRain));
  return daylightColour*sum*stride*(.041+.18*pow(forward,11.));
}
`;

// Table in radiance per steradian. Integrate over the actual visible
// crescent after reflection, since its azimuth changes along the sheet.
export const dropletLight = `
uniform sampler2D dropTable;
vec3 phaseFunction(float cosine){
  float theta=acos(clamp(cosine,-1.,1.));
  float bin=clamp(theta*${bins / angularLimit}-.5,0.,${bins - 1}.);
  int k=min(${bins - 2},int(bin));
  return mix(texelFetch(dropTable,ivec2(k,0),0).rgb,
    texelFetch(dropTable,ivec2(k+1,0),0).rgb,bin-float(k));
}
// A shutter edge or the edge of the mirror may cut through the
// crescent. Integrate the directions that actually reach this drop.
vec3 dropLight(vec3 q,vec3 v,float background){
  if(aboveMirror(q)<-.0002 || abs(q.y-turn.y)>1.34)return vec3(0.);
  vec3 sum=vec3(0.);
  for(int i=0;i<32;i++){
    if(foldedRay(q,i)<=0.)continue;
    vec3 incoming=normalize(reflect(vec3(slopes[i].x,1.,slopes[i].y),mirrorNormal));
    sum+=phaseFunction(dot(incoming,v))+background;
  }
  if(max(sum.r,max(sum.g,sum.b))<=0.)return vec3(0.);
  return sum*mirrorPath(q)/32.;
}
// Single scattering integral through the drop curtain with extinction
// before and after the event. Normalize for source-over compositing.
float escapeFactor(float opticalDepth,float mu){
  float outward=max(.08,abs(mu));
  float a=opticalDepth/sunlightIntoRain.z,b=opticalDepth/outward;
  float c=mu>0.?a-b:a+b;
  float rate=abs(c)<.001?1.:(1.-exp(-c))/c;
  float result=rate*b*(mu>0.?exp(-b):1.);
  return result/max(.0001,1.-exp(-b));
}
`;
