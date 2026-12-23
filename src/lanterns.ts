import * as T from 'three';
import { instancedVisitor } from './sun.ts';

// All three shutters are aimed at the same circular field on the west wall.
// The emitters are 15 cm squares. A rotated, stratified pattern avoids
// aligning the penumbra samples with the square edges of the visitor's mask.
export const sourceX = -8.2,
  sourceY = 1.32,
  separation = 1.45;
export const screenX = -14.9,
  screenY = 1.65;
export const lampSamples = Array.from({ length: 32 }, (_, i) =>
  new T.Vector2((i + 0.5) / 32 - 0.5, (((13 * i + 6) % 32) + 0.5) / 32 - 0.5).multiplyScalar(0.15),
);
const positions = `vec2[32](${lampSamples.map((s) => 'vec2(' + s.toArray().join(',') + ')').join(',')})`;
const camera = `
const vec2 offsets[32]=${positions};
const float originX=${sourceX};
const float originY=${sourceY};
vec2 tile(int i){return vec2(i%10,i/10);}
vec2 emitter(int i){
  return vec2(float(i/32-1)*${separation},originY)+offsets[i%32];
}
vec2 axis(float z){
  return (vec2(0.,${screenY})-vec2(z,originY))/${(sourceX - screenX).toFixed(3)};
}
`;
export const theatre =
  camera +
  `
uniform highp sampler2DShadow lanternDepth;
float beamProfile(vec2 q){
  return 1.-smoothstep(.338,.449,length(q));
}
float projector(int channel,vec3 nn){
  float distance=originX-p.x;
  if(distance<.03)return 0.;
  float z=float(channel-1)*${separation};
  vec2 aim=axis(z);
  vec2 relative=p.zy-vec2(z,originY);
  if(length(relative-aim*distance)>.46*distance+.109)return 0.;
  vec3 direction=vec3(distance,-relative.yx);
  float radiance=dot(normalize(direction),nn);
  if(radiance<=0.)return 0.;
  float amount=0.;
  float depth=1.-.1/max(distance-.002,.1);
  for(int j=0;j<32;j++){
    int i=j+32*channel;
    vec2 local=(p.zy-emitter(i))/distance-aim;
    float weight=beamProfile(local);
    if(weight<=0.)continue;
    vec2 uv=tile(i)+.5+local/1.04;
    amount+=weight*texture(lanternDepth,vec3(.1*uv,depth));
  }
  return hallPath(p,p+direction)*amount/32.*radiance*55./(.12+dot(direction,direction));
}
// Low aerosol density in the dry aisle. At each sample, take one ray
// through the square source, stratifying over the length of the chord.
vec3 lanternAir(vec3 start,vec3 ray,float distanceLimit,float jitter){
  vec3 scattered=vec3(0.);
  if(bays.x<.001||min(start.x,start.x+ray.x*distanceLimit)>originX)return scattered;
  float stepSize=distanceLimit/24.;
  for(int i=0;i<24;i++){
    vec3 q=start+ray*(float(i)+jitter)*stepSize;
    float d=originX-q.x;
    if(d<.09||d>6.8||q.y>4.89||abs(q.z)>3.36)continue;
    for(int k=0;k<3;k++){
      int j=k*32+(i*5+int(jitter*32.))%32;
      vec2 relative=q.zy-emitter(j);
      vec2 local=relative/d-axis(float(k-1)*${separation});
      float weight=beamProfile(local);
      if(weight<=0.)continue;
      vec2 uv=tile(j)+.5+local/1.04;
      float transmission=texture(lanternDepth,vec3(.1*uv,1.-.1/d));
      float range=d*d+dot(relative,relative);
      float mu=dot(ray,vec3(d,-relative.yx))*inversesqrt(range);
      scattered[k]+=hallPath(start,q)*clearPath(sqrt(range))*transmission*weight*(.5+pow(max(0.,mu),8.))/(.068+range);
    }
  }
  return .011*scattered*stepSize*smoothstep(0.,1.,bays.x);
}
`;

// One perspective depth tile per source sample. Clip fragments at the
// individual tile boundary even when a visitor stands beside the lamp.
export function lanternShadows(person: T.Group) {
  const depth = new T.DepthTexture(3840, 3840);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const atlas = new T.WebGLRenderTarget(3840, 3840, { depthTexture: depth, format: T.RedFormat });
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    colorWrite: false,
    vertexShader:
      camera +
      `
      varying vec2 offset;
      void main(){
        int i=gl_InstanceID;
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        float d=originX-p.x;
        vec2 shift=(p.zy-emitter(i)-d*axis(float(i/32-1)*${separation}))/1.04;
        vec2 cell=tile(i)+.5;
        offset=shift;
        gl_Position=vec4((cell*.2-1.)*d+.2*shift,d-.2,d);
      }`,
    fragmentShader: `
      varying vec2 offset;
      void main(){
        if(any(greaterThan(abs(offset)*gl_FragCoord.w,vec2(.5))))discard;
        gl_FragColor=vec4(0.);
      }`,
  });
  const update = instancedVisitor(person, material, 3 * lampSamples.length, atlas);
  return { depth, update };
}
