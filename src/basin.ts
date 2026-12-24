import { silver } from './cistern.ts';
import * as T from 'three';
import { waterIndex } from './jet.ts';

import {
  groundGlass,
  coping,
  depth,
  poolWidth,
  poolLength,
  bathX,
  bathZ,
  westBank,
  centreZ,
} from './wake.ts';

const mapSize = 1024;

// For the sunlight in these channels, only the west wall can intercept
// a ray on its way to the bed. Unfold it outwards at the floor joint.
export function landing(x: number, z: number, side: number, h: number, dir: T.Vector3) {
  const low = side * bathX - poolWidth * 0.5;
  const bedT = -(depth + h) / dir.y;
  const wallT = (low - x) / dir.x;
  if (wallT < 0 || wallT > bedT) return new T.Vector2(x + dir.x * bedT, z + dir.z * bedT);
  return new T.Vector2(low - (depth + h + dir.y * wallT), z + dir.z * wallT);
}

// Position, normal and refraction all come from the same functions. Keep
// water on an indexed grid with separate boundaries for the stone coping.
export function poolMesh(mat: T.Material, x: number, z: number, width: number, length: number) {
  const moving = x === -bathX && z === bathZ;
  const g = new T.PlaneGeometry(width, length, moving ? 240 : 1, moving ? 144 : 1)
    .rotateX(-Math.PI / 2)
    .translate(x, 0, z);
  const a = new Float32Array(g.attributes.position!.count * 4);
  for (let i = 0; i < a.length; i += 4) {
    a[i] = 0.024;
    a[i + 1] = 0.043;
    a[i + 2] = 0.061;
    a[i + 3] = 12;
  }
  g.setAttribute('finish', new T.BufferAttribute(a, 4));
  return new T.Mesh(g, mat);
}

export const waterOptics = `
const float waterDepth=${depth};
const float etaWater=${1 / waterIndex};
const vec3 absorption=vec3(.44,.19,.124);
vec2 bankDistances(vec2 local,vec2 extent,vec2 dir){
  vec2 gaps=max(vec2(0.),extent-sign(dir)*local);
  vec2 times=gaps/max(abs(dir),vec2(1.e-8));
  return mix(vec2(1.e8),times,greaterThan(abs(dir),vec2(1.e-8)));
}
vec2 fresnelComponents(float cosine,float eta){
  float c=clamp(cosine,0.,1.);
  float discriminant=1.-eta*eta*(1.-c*c);
  if(discriminant<=0.)return vec2(1.);
  float transmitted=sqrt(discriminant);
  float rs=(eta*c-transmitted)/(eta*c+transmitted);
  float rp=(c-eta*transmitted)/(c+eta*transmitted);
  return vec2(rs*rs,rp*rp);
}
vec2 waterComponents(float cosine){
  return fresnelComponents(cosine,etaWater);
}
float waterReflectance(float cosine){
  return dot(waterComponents(cosine),vec2(.5));
}
`;

// One displacement field, including the derivatives used by Snell's law.
// Use explicit bilinear interpolation even without OES_texture_float_linear.
export const waves =
  waterOptics +
  `
uniform highp sampler2D wake;
uniform float waterLevel;
uniform bool disturbed;
vec3 elevation(vec2 at){
  if(at.y>0.||at.x>0.)return vec3(0.);
  if(!disturbed)return vec3(0.,waterLevel,0.);
  vec2 uv=(at-vec2(${westBank},${bathZ - poolLength / 2}))/vec2(${poolWidth},${poolLength});
  ivec2 last=textureSize(wake,0)-1;
  vec2 p=clamp(uv,vec2(0.),vec2(1.))*vec2(last);
  ivec2 a=min(ivec2(p),last-1);
  vec2 f=p-vec2(a);
  vec3 lo=mix(texelFetch(wake,a,0).rgb,texelFetch(wake,a+ivec2(1,0),0).rgb,f.x);
  vec3 hi=mix(texelFetch(wake,a+ivec2(0,1),0).rgb,texelFetch(wake,a+ivec2(1,1),0).rgb,f.x);
  return mix(lo,hi,f.y);
}
`;

export const bathPaths = `
uniform float fillLevel,silverOpen;
const vec3 facet=vec3(${-Math.sin(silver.tilt)},${Math.cos(silver.tilt)},0.);
float silverAt(vec2 at){
  vec2 q=at-vec2(${silver.x},${silver.z});
  return (1.-smoothstep(${silver.half - 0.003},${silver.half + 0.003},abs(q.x)))*
    (1.-smoothstep(0.,.004,abs(q.y)-${silver.length / 2}*silverOpen))*step(.001,silverOpen);
}
const float innerBank=${bathX - poolWidth / 2};
const float outerBank=${bathX + poolWidth / 2};
const float wallPlane=${groundGlass.x};
const float rimHeight=${coping.top};
float rimClearance(vec3 at,vec2 l){
  float x=at.x+(rimHeight-at.y)*l.x;
  return step(innerBank,abs(x))*step(abs(x),outerBank);
}
// In the footprint of the shaft the two inner edges are the only
// obstructions. Follow the ray up to the coping, including the shadow
// cast from the east bank onto the dry side of the walkway.
float clearsBank(vec3 at,vec2 l){
  if(at.y>=rimHeight)return 1.;
  float edge=at.x<0.?-innerBank:innerBank-${coping.width};
  if(at.x>=edge+.0001)return 1.;
  return step(at.x+(rimHeight-at.y)*l.x,edge);
}
// Half of the floating point atlas for each receiver. Bed coordinates
// span 3.5 m by 5 m, including the unfolded bank, wall coordinates span 10 m by 16 m.
vec2 bedUV(vec2 p){return (p+vec2(5.2,10.))/vec2(7.,5.);}
vec2 wallUV(vec2 zy){return vec2(.5,0.)+(zy+vec2(12.5,0.))/vec2(20.,16.);}
`;

// In flight, transport eight bundles through the moving surface in both
// directions. Each bundle integrates four solar samples for occlusion.
// The samples in each group are neighbours in the solar quadrature tree
// (13 has multiplicative inverse 5 modulo 32).
const vertex =
  waves +
  bathPaths +
  `
uniform vec2 slopes[32];
varying vec3 surfacePoint, normalAtWater;
flat varying int groupId;
flat varying float returning;
varying vec3 viaSilver;
varying vec2 landingSite;
void main(){
  returning=float(gl_InstanceID/8);
  viaSilver=vec3(0.);
  landingSite=vec2(0.);
  groupId=gl_InstanceID%8;
  vec2 l=vec2(0.);
  for(int j=0;j<4;j++)l+=.25*slopes[(5*(groupId*4+j))%32];
  vec2 entry=position.xz;
  vec3 wave=elevation(entry);
  normalAtWater=normalize(vec3(wave.x,1.,wave.z));
  surfacePoint=vec3(entry.x,wave.y,entry.y);
  vec3 incident=normalize(vec3(-l.x,-1.,-l.y));
  vec2 uv;
  if(returning==1.){
    vec3 outRay=reflect(incident,normalAtWater);
    float t=(wallPlane-entry.x)/min(-.001,outRay.x);
    uv=wallUV((surfacePoint+t*outRay).zy);
  }else{
    vec3 dir=refract(incident,normalAtWater,etaWater);
    float bedT=-(waterDepth+wave.y)/dir.y;
    landingSite=entry+dir.xz*bedT;
    uv=bedUV(landingSite);
    if(returning==2.){
      // Back up through the water from the blazed insert. Intersect the
      // displaced surface again before testing the internal critical angle.
      vec3 up=reflect(dir,facet);
      float t=waterDepth/max(.1,up.y);
      vec3 wave2;
      for(int k=0;k<4;k++){
        wave2=elevation(landingSite+t*up.xz);
        t=(waterDepth+wave2.y)/max(.1,up.y);
      }
      vec3 n=normalize(vec3(wave2.x,1.,wave2.z));
      vec2 point=landingSite+t*up.xz;
      vec3 down=reflect(up,n);
      float bottom=(wave2.y+waterDepth)/max(.01,-down.y);
      float wall=(-outerBank-point.x)/min(-.001,down.x);
      float travel=min(wall,bottom);
      vec2 receiver=point+travel*down.xz;
      if(wall<bottom)receiver.x=-outerBank-(waterDepth+wave2.y+wall*down.y);
      uv=bedUV(receiver);
      viaSilver=vec3(bedT+t+travel,dot(n,up),wall);
    }
  }
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

const fragment = `
varying vec3 surfacePoint, normalAtWater;
flat varying int groupId;
flat varying float returning;
varying vec3 viaSilver;
varying vec2 landingSite;
void main(){
  if((gl_FragCoord.x>=${mapSize / 2}.0)!=(returning==1.))discard;
  vec3 a=dFdx(surfacePoint), b=dFdy(surfacePoint);
  // Ratio of incident surface area to receiver area. Overlapping folds
  // add radiance on both sides of a focus.
  float gain=length(cross(a,b))*${mapSize * mapSize}.0/(returning==1.?320.:35.);
  vec3 normal=normalize(normalAtWater);
  float flux=0.;
  for(int j=0;j<4;j++){
    int i=(5*(groupId*4+j))%32;
    vec2 l=slopes[i];
    vec2 q=surfacePoint.xz-focus-surfacePoint.y*l+15.*(l-slope);
    float coverage=aperture(q,l,i,15.-surfacePoint.y)*rimClearance(surfacePoint,l);
    if(coverage<=0.)continue;
    float c=max(0.,dot(normal,normalize(vec3(l.x,1.,l.y))));
    float f=waterReflectance(c);
    flux+=c*coverage*visible(surfacePoint,i,1.)*(returning==1.?f:1.-f);
  }
  float range=(waterDepth+surfacePoint.y)/max(.01,-refract(-toSun,normal,etaWater).y);
  vec3 transmittance=returning==1.?vec3(1.):exp(-absorption*range);
  if(returning==2.){
    vec2 internal=fresnelComponents(viaSilver.y,1./etaWater);
    transmittance=exp(-absorption*viaSilver.x)*${silver.reflectance}*silverAt(landingSite)*
      dot(internal,vec2(.5))*step(.0,viaSilver.z);
  }
  gl_FragColor=vec4(transmittance*min(96.,gain)*flux/32.,1.);
}`;

export function causticMap(uniforms: Record<string, T.IUniform>, optics: string) {
  const target = new T.WebGLRenderTarget(mapSize, mapSize, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: optics + fragment,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  // Only a strip of the west pool is ever both disturbed and reached
  // by daylight. The east pool is always traced backwards analytically.
  const patch = new T.PlaneGeometry(1.12, 4.8, 126, 112).rotateX(-Math.PI / 2);
  patch.translate(-bathX + poolWidth / 2 - 0.56, 0, centreZ);
  const mesh = new T.InstancedMesh(patch, material, 24);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    texture: target.texture,
    draw(renderer: T.WebGLRenderer) {
      mesh.count = uniforms.silverOpen!.value > 0 ? 24 : 16;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
  };
}

export const waterImage = `
// Follow the specular ray to the ceiling or a wall. Project that point
// into the planar reflection, rather than scrolling a noise displacement.
vec3 waterImage(vec3 x,vec3 ray,vec2 screen,vec3 centre,vec3 extent){
  if(ray.y<=0.)return textureLod(reflectedFloor,screen,.62).rgb;
  vec3 t=(extent-sign(ray)*(x-centre))/max(abs(ray),vec3(.0000001));
  float lengthToRoom=min(t.x,min(t.y,t.z));
  vec3 hit=x+ray*lengthToRoom;
  vec4 c=projectionMatrix*viewMatrix*vec4(hit.x,-hit.y,hit.z,1.);
  vec2 uv=c.xy/max(.01,c.w)*.5+.5;
  uv.x=1.-uv.x;
  vec2 edge=min(uv,1.-uv);
  float support=smoothstep(0.,.065,min(edge.x,edge.y))*smoothstep(.0,.06,ray.y);
  vec3 distant=textureLod(reflectedFloor,mix(screen,uv,support),.62).rgb;
  return distant;
}
`;

// Integrate a Lambertian bed's return from the underside of the free
// surface. The projected solid angle is uniform in sin²(theta). Split at
// the critical angle so that each bin lies entirely in one Fresnel regime.
export function bounceDirections() {
  const critical = 1 / (waterIndex * waterIndex);
  const rays: T.Vector4[] = [];
  for (const [a, b] of [
    [0, critical],
    [critical, 1],
  ] as const) {
    for (let i = 0; i < 64; i++) {
      const s2 = a + ((b - a) * (i + 0.5)) / 64;
      const phi = i * Math.PI * (3 - Math.sqrt(5));
      rays.push(
        new T.Vector4(
          Math.sqrt(s2) * Math.cos(phi),
          Math.sqrt(1 - s2),
          Math.sqrt(s2) * Math.sin(phi),
          (b - a) / 64,
        ),
      );
    }
  }
  return rays;
}

export function bedBounce(uniforms: Record<string, T.IUniform>, solarBed: string) {
  const image = () => new T.WebGLRenderTarget(128, 144, { type: T.HalfFloatType, depthBuffer: false });
  const direct = image(),
    bounce = image();
  const camera = new T.OrthographicCamera();
  const quad = new T.PlaneGeometry(2, 2);
  function stage(body: string, params: Record<string, T.IUniform>) {
    const material = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: params,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        solarBed +
        `
vec2 bedPosition(){
  vec2 uv=gl_FragCoord.xy/vec2(128.,144.);
  return vec2(sign(uv.x-.5)*mix(innerBank,outerBank,fract(2.*uv.x)),focus.y+9.*(uv.y-.5));
}
` +
        body,
    });
    const pass = new T.Mesh(quad, material);
    pass.frustumCulled = false;
    return pass;
  }
  const receive = stage(
    `
void main(){
  vec2 at=bedPosition();
  vec3 hit=vec3(at.x,-waterDepth,at.y);
  vec3 power;
  if(at.x<0.&&(disturbed||silverOpen>0.)){
    power=textureLod(bed,bedUV(at),2.6).rgb*(1.-silverAt(at));
  }else power=stillLight(hit,true,fillLevel);
  // Mean diffuse reflectance including the open area of the feed holes.
  gl_FragColor=vec4(power*vec3(.113,.111,.104),1.);
}`,
    uniforms,
  );
  const reflectPass = stage(
    `
uniform sampler2D lit;
uniform vec4 samples[128];
void main(){
  vec2 at=bedPosition();
  vec3 sum=vec3(0.);
  float height=fillLevel+waterDepth;
  for(int j=0;j<128;j++){
    vec3 up=samples[j].xyz;
    float t=height/up.y;
    vec3 normal=vec3(0.,1.,0.);
    if(disturbed&&at.x<0.){
      vec3 wave=elevation(at+t*up.xz);
      t=(waterDepth+wave.y)/up.y;
      wave=elevation(at+t*up.xz);
      normal=normalize(vec3(wave.x,1.,wave.z));
      t=(waterDepth+wave.y)/up.y;
    }
    vec2 hit=at+t*up.xz;
    float wall=sign(at.x)*hit.x;
    if(wall<innerBank||wall>outerBank)continue;
    vec3 down=reflect(up,normal);
    if(down.y>=0.)continue;
    float d=-t*up.y/down.y;
    vec2 end=hit+d*down.xz;
    wall=sign(at.x)*end.x;
    if(wall<innerBank||wall>outerBank||abs(end.y-focus.y)>4.5)continue;
    float reflectance=dot(fresnelComponents(dot(up,normal),1./etaWater),vec2(.5));
    vec2 uv=wetUV(end);
    float offset=.5*step(0.,at.x);
    uv.x=offset+clamp(uv.x-offset,.004,.496);
    sum+=textureLod(lit,uv,0.).rgb*exp(-absorption*(t+d))*reflectance*samples[j].w;
  }
  gl_FragColor=vec4(sum,1.);
}`,
    { ...uniforms, lit: { value: direct.texture }, samples: { value: bounceDirections() } },
  );
  return {
    texture: bounce.texture,
    draw(renderer: T.WebGLRenderer) {
      renderer.setRenderTarget(direct);
      renderer.render(receive, camera);
      renderer.setRenderTarget(bounce);
      renderer.render(reflectPass, camera);
    },
  };
}
