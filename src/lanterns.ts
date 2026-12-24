import { fibre } from './fibre.ts';
import * as T from 'three';
import { extinction } from './transport.ts';
import { instancedVisitor } from './sun.ts';

import {
  screenRadius,
  screenX,
  screenY,
  sourceX,
  sourceY,
  stageX,
  stageZ,
  separation,
  field,
  fieldArea,
  inlets,
  inletZ,
  radius,
  colourCable,
  cableSpan,
} from './colourPlan.ts';

// Local coordinates keep the shadow camera and all three exit pupils
// in the same frame. The grating's blue end feeds the westernmost pupil.
export const lampSamples = Array.from({ length: 32 }, (_, i) =>
  new T.Vector2((i + 0.5) / 32 - 0.5, (((13 * i + 6) % 32) + 0.5) / 32 - 0.5).multiplyScalar(field.pupil),
);
const positions = `vec2[32](${lampSamples.map((s) => 'vec2(' + s.toArray().join(',') + ')').join(',')})`;
// Each depth tile need cover only the field stop plus a PCF border.
// At 192 pixels this resolves under 2 mm per metre of throw.
const atlasWidth = 10 * 192;
const tileSpan = 2 * field.outer + 0.024;
const camera = `
vec3 inStage(vec3 world){return vec3(${stageZ}-world.z,world.y,world.x-${stageX});}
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
const projection =
  camera +
  `
uniform highp sampler2DShadow lanternDepth;
const float fieldArea=${fieldArea};
float beamProfile(vec2 q){
  return 1.-smoothstep(${field.inner},${field.outer},length(q));
}
float projector(int channel,vec3 p,vec3 nn){
  float distance=originX-p.x;
  if(distance<.03||distance>7.)return 0.;
  float z=float(channel-1)*${separation};
  vec2 aim=axis(z);
  vec2 relative=p.zy-vec2(z,originY);
  if(length(relative-aim*distance)>${field.outer}*distance+${field.pupil / Math.SQRT2})return 0.;

  float amount=0.;
  float depth=1.-.1/max(distance-.002,.1);
  for(int j=0;j<32;j++){
    int i=j+32*channel;
    vec2 local=(p.zy-emitter(i))/distance-aim;
    float weight=beamProfile(local);
    if(weight<=0.)continue;
    vec2 uv=tile(i)+.5+local/${tileSpan};
    // A flat field in slope space. The surface Jacobian is the
    // receiving cosine divided by the axial cosine and squared depth.
    vec3 incoming=vec3(1.,-(local+aim).yx);
    float projected=max(0.,dot(incoming,nn));
    amount+=projected*clearPath(distance*length(incoming))*weight*texture(lanternDepth,vec3(.1*uv,depth));
  }
  return amount/(32.*fieldArea*distance*distance);
}
`;
export const theatre =
  projection +
  `
uniform sampler2D screenField;
uniform sampler2D pickups;
const vec3 inletX=vec3(${inlets.join(',')});
const float inletZ=${inletZ};
mat3 collected(){
  return mat3(texelFetch(pickups,ivec2(0,0),6).rgb,texelFetch(pickups,ivec2(1,0),6).rgb,
              texelFetch(pickups,ivec2(2,0),6).rgb);
}
// Clip to each finite pupil's expanding field, including the near face
// of the barrel and the plaster. A side-on view can have a very short
// illuminated chord, even if the ray spends metres in the theatre.
bool cutField(inout vec2 limits, float a, float b){
  if(abs(b)<1.e-7)return a>=0.;
  float t=-a/b;
  if(b>0.)limits.x=max(limits.x,t);
  else limits.y=min(limits.y,t);
  return limits.x<limits.y;
}
float lanternChord(int k, vec3 start,vec3 ray,float distanceLimit,float jitter){
  float depth=originX-start.x;
  vec2 limits=vec2(0.,distanceLimit);
  if(!cutField(limits,depth-.09,-ray.x)||!cutField(limits,start.x-(${screenX}),ray.x))return 0.;
  float z=float(k-1)*${separation};
  vec2 aim=axis(z);
  vec2 offset=start.zy-vec2(z,originY)-depth*aim;
  vec2 slope=ray.zy+ray.x*aim;
  float width=${field.pupil / 2}+${field.outer}*depth;
  float growth=-${field.outer}*ray.x;
  for(int j=0;j<2;j++){
    if(!cutField(limits,width-offset[j],growth-slope[j])||
       !cutField(limits,width+offset[j],growth+slope[j]))return 0.;
  }
  // Sample uniformly in reciprocal axial distance. The Jacobian
  // cancels 1/d² exactly and resolves the steep falloff near the exit.
  // Stratify the other dimension across all 32 points on the pupil.
  vec2 endDepth=depth-ray.x*limits;
  float span=limits.y-limits.x;
  float sum=0.;
  for(int i=0;i<32;i++){
    float u=(float(i)+jitter)/32.;
    float t=limits.x+span*u*endDepth.x/mix(endDepth.y,endDepth.x,u);
    float d=depth-ray.x*t;
    int j=k*32+(i*5+int(jitter*32.))%32;
    vec2 angular=(start.zy+ray.zy*t-emitter(j))/d;
    vec2 local=angular-aim;
    float weight=beamProfile(local);
    if(weight<=0.)continue;
    vec2 uv=tile(j)+.5+local/${tileSpan};
    float transmission=texture(lanternDepth,vec3(.1*uv,1.-.1/d));
    vec3 incoming=vec3(1.,-angular.yx);
    float range=length(incoming);
    float mu=dot(ray,incoming)/range;
    sum+=clearPath(t+range*d)*transmission*weight*range*(.5+9.*pow(max(0.,mu),8.));
  }
  return sum*span/(32.*fieldArea*endDepth.x*endDepth.y);
}
vec3 lanternAir(vec3 world,vec3 dir,float distanceLimit,float jitter,mat3 power){
  vec3 start=inStage(world);
  vec3 ray=vec3(-dir.z,dir.y,dir.x);
  vec3 scattered=vec3(0.);
  for(int k=0;k<3;k++)scattered[k]=lanternChord(k,start,ray,distanceLimit,jitter);
  return (power*scattered)*(.0015/4.);
}
vec3 stageLight(vec3 world,vec3 normal,mat3 power,int kind){
  vec3 p=inStage(world),nn=vec3(-normal.z,normal.y,normal.x);
  if(p.x>originX||p.x< -15.||abs(p.z)>${separation + 0.4}||p.y>3.51)return vec3(0.);
  if(kind==13){
    vec2 uv=.5+(p.zy-vec2(0.,${screenY}))/${screenRadius * 2};
    vec3 beams=texture2D(screenField,uv).rgb;
    // The local relief perturbs the cosine. Apply the mean direction
    // of each bundle within the 15 cm aperture.
    for(int k=0;k<3;k++){
      vec2 relative=vec2(float(k-1)*${separation},originY)-p.zy;
      beams[k]*=max(0.,dot(nn,vec3(1.,relative.yx/(originX-p.x))));
    }
    return power*beams;
  }
  vec3 beams=vec3(projector(0,p,nn),projector(1,p,nn),projector(2,p,nn));
  return power*beams;
}
// The illuminated plaster acts as an extended source. Integrate the
// actual shadows over sixteen patches. Keep the three powers separate
// until after the geometric exchange so a blocked inlet tints the return.
vec3 plasterReturn(vec3 world,vec3 normal,mat3 power){
  vec3 delta=vec3(${stageX},${screenY},${stageZ - screenX})-world;
  if(delta.z<=.01||dot(delta,delta)>196.)return vec3(0.);
  vec3 receipt=vec3(0.);
  const float radius2=${(screenRadius / 2) ** 2 / Math.PI};
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
    vec2 uv=(vec2(i,j)+.5)*.25;
    vec3 toPatch=delta+vec3((uv-.5)*${screenRadius * 2},0.);
    float d2=max(.00001,dot(toPatch,toPatch));
    float cosines=toPatch.z*max(0.,dot(toPatch,normal))/d2;
    vec3 field=texelFetch(screenField,ivec2(i,j),7).rgb;
    receipt+=field*clearPath(sqrt(d2))*cosines*radius2/(radius2+d2);
  }
  return (power*receipt)*vec3(.93,.90,.86)*(1.-smoothstep(100.,196.,dot(delta,delta)));
}
${fibre}
// Integral of a periodic clear interval. Average over the actual pixel
// footprint so the lens grid survives oblique views without moiré.
vec2 clearLength(vec2 u){
  return floor(u)*.91+clamp(fract(u)-.045,vec2(0.),vec2(.91));
}
// A walkable glass cover over the three bundles. They leave the lens
// cells parallel, fan inward below the aisle, then rise inside the stems.
vec3 pickupCover(vec3 point,vec3 v,vec3 body,vec3 incident,mat3 power){
  float offset=point.z-inletZ;
  vec3 ray=refract(-v,vec3(0.,1.,0.),1./1.52);
  vec2 below=point.xz+${colourCable.depth}*ray.xz/max(.01,-ray.y);
  vec2 dx=dFdx(below),dy=dFdy(below);
  // Take derivatives before any ray can leave through a frame edge.
  vec2 size=max(fwidth(point.xz),vec2(.0002));
  if(offset< -${radius + 0.08}||point.z>${stageZ - sourceX}||point.x<41.6)return body;
  float span=${cableSpan.toFixed(3)};
  float u=smoothstep(0.,span,offset);
  float under=smoothstep(0.,span,below.y-inletZ);
  for(int i=0;i<3;i++){
    vec2 uv=vec2(point.x-inletX[i],offset);
    float r=length(uv);
    float aa=clamp(.65*dot(abs(uv)/max(.0001,r),size),.0004,.012);
    if(r<=${radius + 0.065}+aa){
      float annulus=abs(r-${radius + 0.033});
      vec3 ring=mix(body*vec3(.84,.5,.21),body*.12,smoothstep(.018-aa,.023+aa,annulus));
      float lens=1.-smoothstep(${radius}-aa,${radius}+aa,r);
      vec2 openPart=(clearLength((uv+.5*size)/.063)-clearLength((uv-.5*size)/.063))*.063/size;
      float rim=clamp(1.-openPart.x*openPart.y,0.,1.);
      float bevel=1.-smoothstep(.006-aa,.013+aa,abs(r-${radius - 0.044}));
      vec3 cover=body*(.064+.19*bevel)+incident*(.025+.13*rim);
      return mix(mix(ring,cover,lens),body,smoothstep(${radius + 0.065}-aa,${radius + 0.065}+aa,r));
    }
    if(offset<0.)continue;
    float endX=${stageX}+float(i-1)*${separation};
    float d=abs(point.x-mix(inletX[i],endX,u));
    if(d>.094)continue;
    if(d>.072)return body*vec3(2.,1.4,.72);
    float lateral=endX-inletX[i];
    float t=clamp((below.y-inletZ)/span,0.,1.);
    vec2 normal=normalize(vec2(1.,-6.*lateral*t*(1.-t)/span));
    float strand=abs(below.x-mix(inletX[i],endX,under))*normal.x;
    float sx=dot(dx,normal),sy=dot(dy,normal);
    float variance=(sx*sx+sy*sy)/12.;
    float sleeve=1.-smoothstep(.012,.036,abs(fract(offset/2.)-.5));
    // Work back from the delivered flux at the exit pupil. Normalize
    // the Gaussian across the bundle and the cosine over the hemisphere.
    float remaining=arcLength(span,lateral,t)+${sourceY + colourCable.depth};
    float flux=exp(${colourCable.loss}*remaining)*${colourCable.scatter / (Math.PI ** 1.5 * colourCable.core)};
    float spread=strandLight(strand,variance,${colourCable.core ** 2});
    vec3 guide=max(vec3(0.),power[i])*flux*spread;
    return mix(body*.22+guide,body*vec3(1.6,1.1,.76),sleeve);
  }
  return body;
}
`;

// One perspective depth tile per source sample. Clip fragments at the
// individual tile boundary even when a visitor stands beside the lamp.
export function lanternShadows(person: T.Group) {
  const depth = new T.DepthTexture(atlasWidth, atlasWidth);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const atlas = new T.WebGLRenderTarget(atlasWidth, atlasWidth, { depthTexture: depth, format: T.RedFormat });
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    colorWrite: false,
    vertexShader:
      camera +
      `
      varying vec2 offset;
      void main(){
        int i=gl_InstanceID;
        vec3 p=inStage((modelMatrix*vec4(position,1.)).xyz);
        float d=originX-p.x;
        vec2 shift=(p.zy-emitter(i)-d*axis(float(i/32-1)*${separation}))/${tileSpan};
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
  const draw = instancedVisitor(person, material, 3 * lampSamples.length, atlas);
  // The field lives on the plaster. One texture supplies the direct
  // image, its reflection, and a diffuse bounce. Reproject only when
  // something can change the relative occlusion of the three apertures.
  const fieldMap = new T.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const receiver = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { lanternDepth: { value: depth } },
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        extinction +
        projection +
        `
    void main(){
      vec2 uv=(gl_FragCoord.xy/512.-.5)*${2 * screenRadius};
      vec3 p=vec3(${screenX},${screenY}+uv.y,uv.x);
      vec3 n=vec3(1.,0.,0.);
      gl_FragColor=vec4(projector(0,p,n),projector(1,p,n),projector(2,p,n),1.);
    }`,
    }),
  );
  const flat = new T.OrthographicCamera();
  receiver.frustumCulled = false;
  let previous = true;
  function update(renderer: T.WebGLRenderer, x: number, z: number, reset = false) {
    const near = Math.abs(x - stageX) < 4 && z > -24.1 && z < -16;
    if (reset || near || previous) {
      draw(renderer);
      renderer.setRenderTarget(fieldMap);
      renderer.render(receiver, flat);
    }
    previous = near;
  }
  return { depth, screenField: fieldMap.texture, update };
}
