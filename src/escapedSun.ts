import * as T from 'three';
import { bathPaths, waves, incidentFlux, viaInsert } from './basin.ts';
import { dry } from './transport.ts';
import { silver } from './cistern.ts';
import { centreZ } from './wake.ts';

// Look west along the shallow escaping rays. Separating the edge,
// the moving figure and the stone keeps all three available even
// when one hides another in the orthographic depth projection.
// The upper rows of the diffuser texture store these three fields.
export const mapWidth = 2048,
  mapRows = 320;
const layers = [
  { x: 0, w: 512, h: 64, extent: 5, top: 0.625, near: 4.41, far: 5.25 },
  { x: 512, w: 768, h: 320, extent: 4.8, top: 2, near: 4.45, far: 7.3 },
  { x: 1280, w: 768, h: 320, extent: 6, top: 2.5, near: 6.22, far: 7.35 },
] as const;
const fields = `
const vec2 target=vec2(${mapWidth}.,${mapRows}.);
struct Layer{vec2 origin;vec2 cells;vec2 extent;float start;float end;};
const Layer faces[3]=Layer[3](${layers.map((f) => 'Layer(vec2(' + f.x + '.,0.),vec2(' + f.w + '.,' + f.h + '.),vec2(' + f.extent + ',' + f.top + '),' + f.near + ',' + f.far + ')').join(',')});
vec2 location(Layer face,vec2 zy){
  return face.cells*(vec2(.5,0.)+vec2(${centreZ}-zy.x,zy.y)/face.extent);
}
`;
export const sprayReturn =
  fields +
  `
// The alpha channel holds the depth of the first opaque surface in
// this layer. Reject neighbours across a deep silhouette, even when
// the small reconstruction kernel on the other side is very bright.
vec3 releaseAt(vec3 site,vec3 normal,bool garment){
  if(!disturbed || silverOpen<=0.||opening<=0.||site.x> -4.4||site.x< -7.35||
    site.y<0.||site.y>2.5||abs(site.z-(${centreZ}))>3.||normal.x<=0.)return vec3(0.);
  Layer face=faces[garment?1:site.x< -6.22?2:0];
  vec2 q=location(face,site.zy);
  if(min(q.x,q.y)<0.||any(greaterThanEqual(q,face.cells)))return vec3(0.);
  vec2 uv=face.origin+q+vec2(0.,1.);
  vec2 pixel=floor(uv-.5);
  vec2 t=uv-pixel-.5;
  float dz=max(.009,.014/max(.2,normal.x));
  vec3 light=vec3(0.);
  for(int j=0;j<4;j++){
    vec2 shift=vec2(j%2,j/2);
    vec2 w=mix(1.-t,t,shift);
    ivec2 at=ivec2(clamp(pixel+shift,face.origin+vec2(0.,1.),face.origin+face.cells+vec2(-1.,0.)));
    vec4 texel=texelFetch(lightProfile,at,0);
    float hit=mix(face.start,face.end,texel.a);
    light+=w.x*w.y*texel.rgb*(1.-smoothstep(.5*dz,dz,abs(hit+site.x)));
  }
  // Deposited per unit projected area. Convert back to local area
  // with the central exit line, which originates over the silver.
  float tilt=site.y/max(.5,-site.x-3.39);
  return sun*directSun*light*max(0.,normal.x-normal.y*tilt);
}
`;
// Project equal patches of the incident wavefront. A vertex a fraction
// beyond the critical angle has no sibling outside. Connecting it to a
// neighbouring triangle would spread energy across the entire wall.
// Use a conservative tent splat for these disconnected small bundles.
const nx = 144,
  nz = 504;
const sw = 1.01,
  sl = 3.48;
const vertex =
  waves +
  bathPaths +
  viaInsert +
  fields +
  `
uniform highp sampler2D westDepth;
uniform vec2 slopes[32];
uniform bool crossing;
flat varying int id,band;
varying vec2 outsidePower;
varying vec3 entry,firstNormal,power;
varying vec2 landingSite,centre;
varying float halfWidth;
float westHit(Layer face,vec3 origin,vec3 ray,int steps){
  // March a projected depth field along increasing westward distance.
  // Refine the first crossing without assuming a planar receiver.
  float lo=face.start;
  float result=1.e5;
  for(int i=1;i<=steps;i++){
    float hi=mix(face.start,face.end,float(i)/float(steps));
    vec2 uv=location(face,(origin+(hi+origin.x)*ray).zy);
    if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,face.cells)))return result;
    float z=texelFetch(westDepth,ivec2(uv+face.origin),0).r;
    float at=mix(face.start,face.end,z);
    if(z<1.&&at<=hi){
      for(int k=0;k<6;k++){
        float x=.5*(lo+hi);
        vec2 p=location(face,(origin+(x+origin.x)*ray).zy);
        float s=texelFetch(westDepth,ivec2(clamp(p,vec2(0.),face.cells-1.)+face.origin),0).r;
        if(s<1.&&mix(face.start,face.end,s)<=x)hi=x;
        else lo=x;
      }
      return hi;
    }
    lo=hi;
  }
  return result;
}
void main(){
  gl_Position=vec4(3.,3.,1.,1.);
  gl_PointSize=1.;
  id=gl_InstanceID%8;
  band=gl_InstanceID/8;
  float eta=inverseIndex[band];
  vec2 skew=fract((float(id)+.5)*vec2(.625,.375));
  vec2 uv=(vec2(gl_VertexID%${nx},gl_VertexID/${nx})+skew)/vec2(${nx}.,${nz}.);
  vec2 site=vec2(-innerBank-${sw},${centreZ - sl / 2})+uv*vec2(${sw},${sl});
  vec3 first=elevation(site);
  entry=vec3(site,first.y).xzy;
  firstNormal=normalize(vec3(first.x,1.,first.z));
  vec2 l=vec2(0.);
  for(int j=0;j<4;j++)l+=.25*slopes[(5*(id*4+j))%32];
  vec3 d=refract(normalize(vec3(-l.x,-1.,-l.y)),firstNormal,eta);
  float t=-(waterDepth+entry.y)/d.y;
  landingSite=site+d.xz*t;
  float silver=silverAt(landingSite);
  if(silver==0.)return;
  ReturnRay path=onSilver(d,landingSite,t);
  float c=dot(path.normal,path.direction);
  vec3 outRay=refract(path.direction,-path.normal,1./eta);
  if(outRay.x>=0.||outRay.y<=0.||path.start.x< -outerBank)return;
  vec3 ray=outRay/(-outRay.x);
  float x=westHit(faces[0],path.start,ray,7);
  int layer=0;
  if(crossing){
    float occluder=westHit(faces[1],path.start,ray,25);
    if(occluder<x){x=occluder;layer=1;}
  }
  if(x>6.22){
    float stone=westHit(faces[2],path.start,ray,15);
    if(stone<x){x=stone;layer=2;}
    if(x>1.e4)return;
  }
  Layer face=faces[layer];
  float travel=x+path.start.x;
  vec3 stop=path.start+ray*travel;
  vec2 loc=location(face,stop.zy);
  if(min(loc.x,loc.y)<0.||any(greaterThanEqual(loc,face.cells)))return;
  centre=face.origin+loc+vec2(0.,1.);
  vec2 f=fresnelComponents(c,1./eta);
  outsidePower=1.-mix(f.yx,f,parallelFraction(d,firstNormal,path));
  vec2 stepSize=face.extent/face.cells;
  float area=${(sw * sl) / (nx * nz)}/(firstNormal.y*stepSize.x*stepSize.y);
  power=vec3(0.);
  power[band]=silver*${silver.reflectance}*area*exp(-absorption[band]*path.submerged-${dry}*travel*length(ray));
  halfWidth=layer==0?2.:3.;
  gl_PointSize=2.*halfWidth+1.;
  gl_Position=vec4(2.*centre/vec2(target.x,target.y+1.)-1.,0.,1.);
}`;
const fragment =
  incidentFlux +
  `
flat varying int id,band;
varying vec2 outsidePower;
varying vec3 entry,firstNormal,power;
varying vec2 landingSite,centre;
varying float halfWidth;
void main(){
  vec2 w=max(vec2(0.),1.-abs(gl_FragCoord.xy-centre)/halfWidth)/halfWidth;
  float flux=dot(outsidePower,bundle(entry,firstNormal,id,false,inverseIndex[band]));
  gl_FragColor=vec4(power*(w.x*w.y*flux*sunlightAt(entry,1.)),0.);
}`;

export function escapedSun(
  uniforms: Record<string, T.IUniform>,
  optics: string,
  fixed: T.Mesh,
  shoe: T.Mesh,
  person: T.Group,
  profile: T.WebGLRenderTarget,
) {
  const depth = new T.DepthTexture(mapWidth, mapRows);
  const target = new T.WebGLRenderTarget(mapWidth, mapRows, { depthTexture: depth, format: T.RedFormat });
  const silhouette = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  const parts = [[fixed, shoe], person.children as T.Mesh[], [fixed]];
  const copies = layers.map((face, i) => {
    const view = new T.OrthographicCamera(
      -face.extent * 0.5,
      face.extent * 0.5,
      face.top,
      0,
      face.near,
      face.far,
    );
    view.position.set(0, 0, centreZ);
    view.lookAt(-1, 0, centreZ);
    const group = new T.Group();
    const meshes = parts[i]!.map((part) => {
      const mesh = new T.Mesh(part.geometry, silhouette);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      return { part, mesh };
    });
    return { face, group, meshes, view };
  });
  const active = { value: false };
  const rays = { ...uniforms, westDepth: { value: depth }, crossing: active };
  const init = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: rays,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
    uniform highp sampler2D westDepth;
    void main(){gl_FragColor=vec4(0.,0.,0.,texelFetch(westDepth,ivec2(gl_FragCoord.xy)-ivec2(0,1),0).r);}`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const grid = new T.InstancedBufferGeometry();
  grid.setAttribute('position', new T.BufferAttribute(new Float32Array(nx * nz * 3), 3));
  grid.instanceCount = 24;
  const photons = new T.Points(
    grid,
    new T.ShaderMaterial({
      uniforms: rays,
      vertexShader: vertex,
      fragmentShader: optics + fragment,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
    }),
  );
  const scene = new T.Scene();
  scene.add(init, photons);
  photons.frustumCulled = init.frustumCulled = false;
  const eye = new T.OrthographicCamera();
  target.scissorTest = true;
  return (renderer: T.WebGLRenderer) => {
    active.value =
      person.position.x > -7.5 && person.position.x < -4.1 && Math.abs(person.position.z - centreZ) < 3.15;
    for (const { face, group, meshes, view } of copies) {
      target.viewport.set(face.x, 0, face.w, face.h);
      target.scissor.copy(target.viewport);
      renderer.setRenderTarget(target);
      if (face === layers[1] && !active.value) {
        renderer.clear();
        continue;
      }
      for (const { part, mesh } of meshes) {
        part.updateWorldMatrix(true, false);
        mesh.matrix.copy(part.matrixWorld);
        mesh.matrixWorldNeedsUpdate = true;
      }
      renderer.render(group, view);
    }
    profile.viewport.set(0, 0, mapWidth, mapRows + 1);
    profile.scissor.set(0, 1, mapWidth, mapRows);
    profile.scissorTest = true;
    renderer.setRenderTarget(profile);
    renderer.render(scene, eye);
  };
}
