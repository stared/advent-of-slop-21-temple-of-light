import { indexOfWater } from './bow.ts';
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
  frontWidth,
  southBank,
  waveGrid,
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
  const moving = x < 0;
  const g = new T.PlaneGeometry(width, length, moving ? waveGrid.x : 1, moving ? waveGrid.z : 1)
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

// Pope & Fry (1997), Table 3. Effective absorption in m^-1 at
// representative red, green and blue wavelengths (630, 550, 460 nm).
export const absorption = [0.2916, 0.0565, 0.00979] as const;
export const waterOptics = `
const float waterDepth=${depth};
const float etaWater=${1 / waterIndex};
const vec3 absorption=vec3(${absorption.join(',')});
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

// Use the same height and derivatives for all primary and secondary rays.
// Use explicit bilinear interpolation even without OES_texture_float_linear.
export const waves =
  waterOptics +
  `
uniform highp sampler2D wake;
uniform float waterLevel,southLevel;
uniform bool disturbed,ripple,filtered;
vec3 waterSample(int pool,vec2 uv){
  ivec2 last=ivec2(${waveGrid.x},${waveGrid.z});
  vec2 p=clamp(uv,vec2(0.),vec2(1.))*vec2(last);
  if(filtered){
    vec2 shift=vec2(0.,float(pool*(last.y+1)));
    return textureLod(wake,(p+shift+.5)/vec2(textureSize(wake,0)),0.).rgb;
  }
  ivec2 a=min(ivec2(p),last-1);
  vec2 f=p-vec2(a);
  a.y+=pool*(last.y+1);
  vec3 lo=mix(texelFetch(wake,a,0).rgb,texelFetch(wake,a+ivec2(1,0),0).rgb,f.x);
  vec3 hi=mix(texelFetch(wake,a+ivec2(0,1),0).rgb,texelFetch(wake,a+ivec2(1,1),0).rgb,f.x);
  return mix(lo,hi,f.y);
}
vec3 elevation(vec2 at){
  if(at.x>0.)return vec3(0.);
  if(at.y>0.){
    if(!ripple)return vec3(0.,southLevel,0.);
    return waterSample(1,(at-vec2(${southBank},${-bathZ - poolLength / 2}))/vec2(${frontWidth},${poolLength}));
  }
  if(!disturbed)return vec3(0.,waterLevel,0.);
  return waterSample(0,(at-vec2(${westBank},${bathZ - poolLength / 2}))/vec2(${poolWidth},${poolLength}));
}
`;

export const bathPaths = `
uniform float fillLevel,silverOpen;
const vec3 facet=vec3(${-Math.sin(silver.tilt)},${Math.cos(silver.tilt)},0.);
float coverEdge(){return ${silver.length / 2}*silverOpen;}
float silverAt(vec2 at){
  vec2 q=at-vec2(${silver.x},${silver.z});
  return (1.-smoothstep(${silver.half - 0.003},${silver.half + 0.003},abs(q.x)))*
    (1.-smoothstep(0.,.004,abs(q.y)-coverEdge()))*step(.001,silverOpen);
}
const float innerBank=${bathX - poolWidth / 2};
const float outerBank=${bathX + poolWidth / 2};
const float wallPlane=${groundGlass.x};
const float rimHeight=${coping.top};
// Half of the floating point atlas for each receiver. Bed coordinates
// span 3.8 m by 5 m, including the unfolded bank, wall coordinates span 10 m by 16 m.
vec2 bedUV(vec2 p){return (p+vec2(5.5,10.))/vec2(7.6,5.);}
vec2 wallUV(vec2 zy){return vec2(.5,0.)+(zy+vec2(12.5,0.))/vec2(20.,16.);}
`;

// The same sky cell as at the roof. The x row of the ray transfer
// Jacobian maps slope covariance to metres at this particular edge.
// A pixel integrates a box in screen space, with variance 1/12 per axis.
export const bankOptics = `
float pixelVariance(float x){
  vec2 d=vec2(dFdx(x),dFdy(x));
  return dot(d,d)/12.;
}
float rimSpan(int i,vec2 gradient,float pixel){
  float width=solarWidth(i,gradient);
  return sqrt(width*width+5.*pixel);
}
float bankWindow(float x,float width){
  return edgeCoverage(innerBank-x,width)*edgeCoverage(x-outerBank,width);
}
float rimClearance(vec3 at,vec2 l,int i,vec2 gradient,float pixel){
  float x=at.x+(rimHeight-at.y)*l.x;
  return bankWindow(sign(at.x)*x,rimSpan(i,gradient,pixel));
}
// The same edge seen from the walkway and through the air.
float clearsBank(vec3 at,vec2 l,int i,float pixel){
  if(at.y>=rimHeight)return 1.;
  float edge=at.x<0.?-innerBank:innerBank-${coping.width};
  if(at.x>=edge+.0001)return 1.;
  float h=rimHeight-at.y;
  return edgeCoverage(at.x+h*l.x-edge,rimSpan(i,vec2(h,0.),pixel));
}
`;

// In flight, transport eight bundles through the moving surface in both
// directions. Each bundle integrates four solar samples for occlusion.
// The samples in each group are neighbours in the solar quadrature tree
// (13 has multiplicative inverse 5 modulo 32).
export const bands = [630, 550, 460].map(indexOfWater);
const dispersion = `
const vec3 inverseIndex=vec3(${bands.map((n) => 1 / n).join(',')});`;
export const viaInsert =
  dispersion +
  `
struct ReturnRay{
  vec3 start;
  vec3 direction;
  vec3 normal;
  float submerged;
};
// Direction of s is perpendicular to the local plane of incidence.
// The metallic turn is modelled as a neutral mirror. Project the first
// two linear components on the second plane before splitting the power.
float parallelFraction(vec3 d,vec3 n,ReturnRay path){
  vec3 s=reflect(cross(d,n),facet);
  vec3 axis=cross(path.direction,path.normal);
  float q=dot(s,axis);
  return min(1.,q*q/max(1.e-10,dot(s,s)*dot(axis,axis)));
}
ReturnRay onSilver(vec3 dir,vec2 at,float distanceIn){
  vec3 up=reflect(dir,facet);
  float t=waterDepth/max(.1,up.y);
  vec3 wave;
  for(int k=0;k<4;k++){
    wave=elevation(at+t*up.xz);
    t=(waterDepth+wave.y)/max(.1,up.y);
  }
  vec2 point=at+t*up.xz;
  return ReturnRay(vec3(point,wave.y).xzy,up,normalize(vec3(wave.x,1.,wave.z)),distanceIn+t);
}`;
const vertex =
  waves +
  bathPaths +
  viaInsert +
  `
uniform vec2 slopes[32];
varying vec3 surfacePoint, normalAtWater;
flat varying int groupId;
flat varying float returning;
flat varying int band;
varying vec4 viaSilver;
varying vec2 landingSite;
void main(){
  // A calm surface uses the inverse path for direct sunlight. Only
  // the three dispersed returns need a forward map in that case.
  int passId=gl_InstanceID/8+(disturbed?0:2);
  returning=float(min(2,passId));
  band=max(0,passId-2);
  viaSilver=vec4(0.);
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
    vec3 dir=refract(incident,normalAtWater,returning==2.?inverseIndex[band]:etaWater);
    float bedT=-(waterDepth+wave.y)/dir.y;
    landingSite=entry+dir.xz*bedT;
    uv=bedUV(landingSite);
    if(returning==2.){
      // Back up through the water from the blazed insert. Intersect the
      // displaced surface again before testing the internal critical angle.
      ReturnRay ray=onSilver(dir,landingSite,bedT);
      vec2 point=ray.start.xz;
      vec3 down=reflect(ray.direction,ray.normal);
      float bottom=(ray.start.y+waterDepth)/max(.01,-down.y);
      float wall=(-outerBank-point.x)/min(-.001,down.x);
      float travel=min(wall,bottom);
      vec2 receiver=point+travel*down.xz;
      if(wall<bottom)receiver.x=-outerBank-(waterDepth+ray.start.y+wall*down.y);
      uv=bedUV(receiver);
      viaSilver=vec4(ray.submerged+travel,dot(ray.normal,ray.direction),wall,parallelFraction(dir,normalAtWater,ray));
    }
  }
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

// The surface reflection, the underwater return and the light escaping
// through a wave all sample the same solar cells and the same shadow.
export const incidentFlux =
  dispersion +
  `
vec2 bundle(vec3 surfacePoint, vec3 normal, int groupId, bool reflection,float eta){
  vec2 flux=vec2(0.);
  for(int j=0;j<4;j++){
    int i=(5*(groupId*4+j))%32;
    vec2 l=slopes[i];
    vec2 q=surfacePoint.xz-focus-surfacePoint.y*l+15.*(l-slope);
    float h=rimHeight-surfacePoint.y;
    float coverage=aperture(q,l,i,15.-surfacePoint.y)*rimClearance(surfacePoint,l,i,vec2(h,0.),0.);
    if(coverage<=0.)continue;
    float c=max(0.,dot(normal,normalize(vec3(l.x,1.,l.y))));
    vec2 f=fresnelComponents(c,eta);
    flux+=c*coverage*visible(surfacePoint,i,1.)*(reflection?f:1.-f);
  }
  return flux/64.;
}
vec2 rotateBasis(vec2 sp,float aligned){
  return mix(sp.yx,sp,clamp(aligned,0.,1.));
}`;
const fragment =
  incidentFlux +
  `
varying vec3 surfacePoint, normalAtWater;
flat varying int groupId;
flat varying float returning;
flat varying int band;
varying vec4 viaSilver;
varying vec2 landingSite;
void main(){
  if((gl_FragCoord.x>=${mapSize / 2}.0)!=(returning==1.))discard;
  vec3 a=dFdx(surfacePoint), b=dFdy(surfacePoint);
  // Ratio of incident surface area to receiver area. Overlapping folds
  // add radiance on both sides of a focus.
  float gain=length(cross(a,b))*${mapSize * mapSize}.0/(returning==1.?320.:38.);
  vec3 normal=normalize(normalAtWater);
  float eta=returning==2.?inverseIndex[band]:etaWater;
  vec2 entering=bundle(surfacePoint,normal,groupId,returning==1.,eta);
  float flux=entering.x+entering.y;
  float range=(waterDepth+surfacePoint.y)/max(.01,-refract(-toSun,normal,etaWater).y);
  vec3 transmittance=returning==1.?vec3(1.):exp(-absorption*range);
  if(returning==0.)transmittance*=sunlightAt(surfacePoint,1.);
  if(returning==2.){
    vec2 internal=fresnelComponents(viaSilver.y,1./eta);
    flux=dot(internal,rotateBasis(entering,viaSilver.w));
    transmittance=vec3(0.);
    transmittance[band]=sunlightAt(surfacePoint,1.)*exp(-absorption[band]*viaSilver.x)*
      ${silver.reflectance}*silverAt(landingSite)*step(.0,viaSilver.z);
  }
  gl_FragColor=vec4(transmittance*min(96.,gain)*flux,1.);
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
  const mesh = new T.InstancedMesh(patch, material, 40);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    texture: target.texture,
    draw(renderer: T.WebGLRenderer) {
      mesh.count = (uniforms.disturbed!.value ? 16 : 0) + (uniforms.silverOpen!.value > 0 ? 24 : 0);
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
export function bounceDirections(halfCount = 64, rotation = 0) {
  const critical = 1 / (waterIndex * waterIndex);
  const rays: T.Vector4[] = [];
  for (const [a, b] of [
    [0, critical],
    [critical, 1],
  ] as const) {
    for (let i = 0; i < halfCount; i++) {
      const s2 = a + ((b - a) * (i + 0.5)) / halfCount;
      const phi = rotation + i * Math.PI * (3 - Math.sqrt(5));
      rays.push(
        new T.Vector4(
          Math.sqrt(s2) * Math.cos(phi),
          Math.sqrt(1 - s2),
          Math.sqrt(s2) * Math.sin(phi),
          (b - a) / halfCount,
        ),
      );
    }
  }
  return rays;
}
