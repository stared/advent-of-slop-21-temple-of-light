import { Vector3 } from 'three';
import { fold, bend, toRain, foldNormal } from './crossing.ts';
import { bins, angularLimit } from './bow.ts';
import { sunlight } from './eclipse.ts';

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
const vec3 turn=${vector(bend)};
const vec3 mirrorNormal=${vector(foldNormal)};
const vec3 sunlightIntoRain=${vector(toRain)};
const float shutterX=${fold.shutterX};
const float halfMirror=${fold.halfLength.toFixed(3)};
const vec3 daylightColour=vec3(1.,.839,.66);
float aboveMirror(vec3 q){
  return dot(q-turn,mirrorNormal);
}
float clippedByMirror(vec3 q){
  if(aboveMirror(q)>-.0005)return 1.;
  float penumbra=.003+.00545*max(0.,turn.y-q.y);
  return smoothstep(-penumbra,penumbra,abs(q.z-turn.z)-halfMirror-.041);
}
float gateTransmission(vec3 q){
  if(q.x>shutterX)return 1.;
  float penumbra=.003+.00463*max(0.,shutterX-q.x);
  return 1.-smoothstep(lift-penumbra,lift+penumbra,q.y);
}
float linkLight(vec3 q){
  float signedDistance=aboveMirror(q);
  if(signedDistance<-.0002 || abs(q.y-turn.y)>1.34)return 0.;
  float through=gateTransmission(q);
  if(through<=0.)return 0.;
  vec3 virtualPoint=q-2.*signedDistance*mirrorNormal;
  float h=22.-virtualPoint.y;
  float dx=abs(virtualPoint.x-32.+.62*h)-.43;
  float dz=abs(virtualPoint.z-turn.z)-halfMirror;
  float w=.00641*h;
  float penumbra=.002+.0093*signedDistance;
  return through*(1.-smoothstep(-penumbra,penumbra,dz))*(1.-smoothstep(-w,w,dx));
}

// Slab clipping in coordinates attached to the outgoing ray. It works
// even when the eye is inside the shaft, or just below it in the throat.
vec2 crossSection(float a,float b,float w){
  float r=1./(abs(b)<.00001?.00001:b);
  return -a*r+vec2(-1.,1.)*abs(r)*w;
}
vec3 sharedAir(vec3 eyePos,vec3 dir,float stopAt,float time){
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
    float intensity=linkLight(sampleAt);
    if(intensity<=0.)continue;
    float mist=textureLod(grain,(sampleAt.zy*1.14+sampleAt.x*.56-vec2(.16,.085)*time)/512.,0.).r;
    float reach=length(sampleAt-turn);
    float pastWater=smoothstep(-41.12,-40.88,sampleAt.z);
    sum+=intensity*(.67+.66*mist)*(1.-.946*pastWater)*exp(-.022*(s+reach));
  }
  float forward=max(0.,dot(-dir,sunlightIntoRain));
  return daylightColour*sum*stride*(.041+.18*pow(forward,11.));
}
`;

// Table in radiance per steradian. Integrate over the actual visible
// crescent after reflection, since its azimuth changes along the sheet.
const response = sunlight
  .filter((_, i) => i % 2 === 0)
  .map((s) => new Vector3(-s.x, -1, -s.y).normalize().reflect(foldNormal));
export const dropletLight = `
uniform sampler2D dropTable;
vec3 primary(float cosine){
  float theta=acos(clamp(cosine,-1.,1.));
  float bin=clamp(theta*${bins / angularLimit}-.5,0.,${bins - 1}.);
  int k=min(${bins - 2},int(bin));
  return mix(texelFetch(dropTable,ivec2(k,0),0).rgb,
    texelFetch(dropTable,ivec2(k+1,0),0).rgb,bin-float(k));
}
vec3 bow(vec3 v){
  float cosTheta=dot(-sunlightIntoRain,v);
  if(cosTheta<.726)return vec3(0.);
  if(cosTheta>.78)return primary(cosTheta);
  vec3 sunRays[${response.length}]=vec3[](${response.map(vector).join(',')});
  vec3 sum=vec3(0.);
  for(int i=0;i<${response.length};i++)sum+=primary(dot(-sunRays[i],v));
  return max(vec3(0.),sum/${response.length}.);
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
