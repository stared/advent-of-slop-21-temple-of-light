import * as T from 'three';
import { airPortal } from './airPortal.ts';
import { finishes } from './finishes.ts';
import { mirrorCamera } from './mirror.ts';
import { extinction } from './transport.ts';
import { westStone } from './westStone.ts';
import { obscura, inWestPassage, adaptationAt, hallMouth } from './westPlan.ts';

const { aperture, radius, tanX, tanY, stop } = obscura;
const origin = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);
const samples = Array.from({ length: 16 }, (_, i) => {
  const theta = i * Math.PI * (3 - Math.sqrt(5));
  const r = radius * Math.sqrt((i + 0.5) / 16);
  return new T.Vector2(Math.cos(theta) * r, Math.sin(theta) * r);
});
const apertureGLSL = `
const vec3 hole=vec3(${aperture.toArray().join(',')});
const vec2 field=vec2(${tanX},${tanY});
uniform vec2 taps[16];
`;

// One perspective per point on the opening. The silhouettes are stored
// independently so a hand near the wall keeps its contact shadow.
function shadows(person: T.Group) {
  const depth = new T.DepthTexture(2048, 1024);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const atlas = new T.WebGLRenderTarget(2048, 1024, { depthTexture: depth, format: T.RedFormat });
  const m = new T.ShaderMaterial({
    uniforms: { taps: { value: samples } },
    side: T.DoubleSide,
    colorWrite: false,
    vertexShader:
      apertureGLSL +
      `
    flat varying vec2 cell;
    void main(){
      int i=gl_InstanceID;
      cell=vec2(i%4,i/4);
      vec3 delta=(instanceMatrix*vec4(position,1.)).xyz-hole;
      float w=-delta.z;
      vec2 uv=(delta.xy-taps[i])/field;
      gl_Position=vec4((uv+(2.*cell-3.)*w)*.25,w-.5,w);
    }`,
    fragmentShader: `
    flat varying vec2 cell;
    void main(){
      if(any(notEqual(floor(gl_FragCoord.xy/vec2(512.,256.)),cell)))discard;
      gl_FragColor=vec4(0.);
    }`,
  });
  const scene = new T.Scene();
  const camera = new T.Camera();
  const body = person.children.map((part) => {
    const mesh = new T.InstancedMesh((part as T.Mesh).geometry, m, samples.length);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  return {
    depth,
    draw(renderer: T.WebGLRenderer) {
      person.updateMatrixWorld(true);
      body.forEach((mesh, i) => {
        for (let j = 0; j < samples.length; j++) mesh.setMatrixAt(j, person.children[i]!.matrixWorld);
        mesh.instanceMatrix.needsUpdate = true;
      });
      renderer.setRenderTarget(atlas);
      renderer.render(scene, camera);
    },
  };
}

const shader =
  apertureGLSL +
  extinction +
  finishes +
  `
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
uniform sampler2D incident, distanceField,reflectedFloor;
uniform mat4 projectionMatrix;
varying vec3 transport;
uniform vec3 underfoot;
uniform bool visitor;
uniform highp sampler2DShadow silhouette;
uniform float gain, opening, received;
uniform bool casting, exposed;
uniform vec3 eye;
uniform int pass;

// A point on a receiver sees the entrance in the direction (hole-p).
// Camera forward is +Z, so camera right is -X. Both image coordinates
// invert on a wall facing the hole. No display or source inside the room.
vec2 imageUV(vec2 direction){
  return .5+vec2(-1.,1.)*direction/(2.*field);
}
float stop(vec2 at){
  vec2 edges=min(at-vec2(${stop.left},${stop.bottom}),vec2(${stop.right},${stop.top})-at);
  return step(0.,min(edges.x,edges.y));
}
vec3 exposedStone(vec3 q,vec3 normal){
  vec3 ray=hole-q;
  float axial=ray.z;
  if(axial<=.118 || dot(ray,normal)<=0.)return vec3(0.);
  vec2 slope=ray.xy/axial;
  if(any(greaterThan(abs(slope),field)))return vec3(0.);
  vec2 uv=imageUV(slope);
  // Convert the pinhole's central depth back to object distance.
  // This includes both the near and far factors in the geometric blur.
  float z=textureLod(distanceField,uv,0.).x;
  float invObject=mix(1./.8,1./90.,z);
  vec2 size=vec2(textureSize(incident,0));
  vec2 diameter=size/field*(1./axial+invObject)*${radius};
  float lod=max(.0,log2(max(diameter.x,diameter.y)*.24));
  vec3 sum=vec3(0.);
  for(int i=0;i<16;i++){
    vec2 h=taps[i];
    vec2 d=slope+h/axial;
    float light=stop(h+${stop.distance}*d)*stop(${stop.distance}*d-h);
    if(light<=0.)continue;
    if(casting){
      vec2 cell=vec2(i%4,i/4);
      vec2 shadow=.5-.5*d/field;
      light*=texture(silhouette,vec3((cell+shadow)*.25,1.-.25/axial-.00014));
    }
    vec3 incoming=textureLod(incident,imageUV(d+h*invObject),lod).rgb;
    sum+=incoming*light;
  }
  // Projected solid angle of the circular opening at this surface.
  // At parallel faces the cosines and distance give cos^4 falloff.
  float r2=dot(ray,ray);
  float coupling=dot(normal,ray)*axial/(r2*r2);
  return sum*coupling*${(radius * radius) / 16}*clearPath(sqrt(r2));
}

void main(){
  int kind=int(surface.w+.5);
  vec3 nn=normalize(n)*(gl_FrontFacing?1.:-1.);
  vec2 st=abs(nn.y)>.6?p.xz:(abs(nn.x)>.6?p.zy:p.xy);
  vec3 view=normalize(cameraPosition-p);
  bool ground=!visitor && abs(p.y)<.00001 && nn.y>.99;
  if(pass==1&&!visitor&&abs(n.y)>.99&&abs(p.y)<.00001)discard;
  if(kind==5){
    vec2 d=view.xy/min(-.001,view.z);
    vec3 light=vec3(0.);
    if(exposed&&view.z<0.&&stop(${stop.distance}*d)>0.)light=textureLod(incident,imageUV(d),.4).rgb;
    gl_FragColor=vec4(min(light*gain,vec3(120.)),1.);
    return;
  }
  Finish f=limestone(st,kind==4?vec2(3.24,2.48):vec2(1.6,.815),kind==4?.64:.23,1.);
  if(kind==1||kind==11) f=bronze(st);
  vec3 albedo=surface.rgb*f.colour;
  vec3 normal=relief(p,nn,f.height);
  vec3 light=vec3(0.);
  if(exposed&&p.x> -18.801&&p.z>=-25.251&&p.z< -19.241){
    light+=exposedStone(p,normal);
  }
  vec3 day=vec3(.026,.024,.021)*(.18+.82*opening);
  vec3 gold=vec3(.007,.009,.012)+vec3(1.,.51,.121)*(.31*received);
  vec3 exchange=visitor?underfoot:transport;
  light+=day*exchange.x+gold*exchange.y;
  // Use the area-mean radiance of the actual illuminated plaster
  // as the third boundary condition for the diffuse interreflection.
  if(exposed&&exchange.z>0.){
    vec3 mean=vec3(0.);
    for(int i=0;i<16;i++){
      vec2 at=(vec2(i%4,i/4)+.5)/4.;
      vec3 face=vec3(mix(-18.8,-2.62,at.x),12.4*at.y,-25.25);
      vec3 ray=hole-face;
      vec2 d=ray.xy/ray.z;
      float m=dot(ray,ray);
      vec3 src=textureLod(incident,imageUV(d),7.).rgb;
      float fraction=ray.z*ray.z/(m*m)*${radius * radius}*stop(${stop.distance}*d);
      mean+=src*fraction;
    }
    light+=mean*(.69/16.)*exchange.z;
  }
  float foot=1.-.75*exp(-3.1*distance(p,eye-vec3(0.,1.62,0.)));
  vec3 colour=albedo*light*gain*foot;
  if(ground && pass==0){
    vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
    vec2 uv=.5+.5*clip.xy/clip.w;
    uv.x=1.-uv.x;
    float c=abs(view.y);
    float t=sqrt(1.-(1.-c*c)/(1.52*1.52));
    vec2 rs=vec2(c,1.52*c),rp=vec2(1.52*t,t);
    vec2 r=(rs-rp)/(rs+rp);
    float fresnel=.5*dot(r,r)*(1.-f.grout);
    vec3 image=textureLod(reflectedFloor,uv,(kind==2?.55:1.55)+f.roughness*1.6).rgb;
    colour=mix(colour,image,fresnel);
  }
  float dist=length(cameraPosition-p);
  if(pass==1)dist*=p.y/max(.0001,p.y-cameraPosition.y);
  if(p.x< -15.&&cameraPosition.x> -15.){
    dist=min(dist,length(cameraPosition-p)*(-15.-p.x)/(cameraPosition.x-p.x));
  }
  gl_FragColor=vec4(colour*clearPath(dist),1.);
}`;

// A virtual eye below the floor can look under a wall into a different
// corridor. Those pixels are outside the visible paving, but can leak
// back through a rough reflection's filter. Extend solid walls down
// in the mirror pass only and retain the extension at the near plane.
const masonryVertex = `
uniform int pass;
attribute vec4 finish;
#ifndef GARMENT
attribute vec3 exchange;
#endif
varying vec3 transport;
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
void main(){
  #ifdef GARMENT
    transport=vec3(0.);
  #else
    transport=exchange;
  #endif
  surface=finish;
  n=mat3(modelMatrix)*normal;
  p=(modelMatrix*vec4(position,1.)).xyz;
  bool extend=pass==1&&abs(n.y)<.01&&abs(p.y)<.00001;
  if(extend)p.y=-.3;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  if(extend)gl_Position.z=-gl_Position.w+.00001;
}
`;

export function darkRoom(shared: Record<string, T.IUniform>, person: T.Group, received: T.IUniform<number>) {
  const apertureCamera = new T.PerspectiveCamera((360 / Math.PI) * Math.atan(tanY), tanX / tanY, 0.8, 90);
  apertureCamera.position.copy(aperture);
  apertureCamera.lookAt(aperture.clone().add(new T.Vector3(0, 0, 1)));
  apertureCamera.updateMatrixWorld(true);
  const image = new T.WebGLRenderTarget(1536, 896, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1536, 896),
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const reflection = new T.WebGLRenderTarget(768, 448, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const virtual = new T.PerspectiveCamera();
  const shade = shadows(person);
  const gain = { value: 1 },
    exposed = { value: false },
    casting = { value: false };
  const underfoot = { value: new T.Vector3() };
  const material = new T.ShaderMaterial({
    uniforms: {
      ...shared,
      gain,
      exposed,
      casting,
      received,
      underfoot,
      visitor: { value: false },
      taps: { value: samples },
      incident: { value: image.texture },
      distanceField: { value: image.depthTexture },
      silhouette: { value: shade.depth },
    },
    vertexShader: masonryVertex,
    fragmentShader: 'uniform sampler2D grain;\n' + shader,
    side: T.DoubleSide,
  });
  const { mesh, floorAt, tread } = westStone(material);
  const portal = airPortal(shared, 2 * hallMouth.half, hallMouth.height);
  portal.rotation.y = Math.PI / 2;
  portal.position.set(hallMouth.x + 0.001, hallMouth.height * 0.5, hallMouth.z);
  mesh.add(portal);
  const clothing = new T.ShaderMaterial({
    uniforms: { ...material.uniforms, visitor: { value: true } },
    defines: { GARMENT: 1 },
    vertexShader: masonryVertex,
    fragmentShader: material.fragmentShader,
    side: T.DoubleSide,
  });
  function advance(x: number, z: number) {
    const dark = inWestPassage(x, z);
    floorAt(x, z, underfoot.value);
    const adaptation = adaptationAt(x, z);
    gain.value = 2 ** adaptation.scale;
    exposed.value = dark && z < -16.5 && x > -26.4;
    casting.value = exposed.value && x > -19.3 && z >= -25.8 && z < -19.24;
    return adaptation;
  }
  function capture(renderer: T.WebGLRenderer, hall: T.Scene, floor: T.Object3D) {
    if (!exposed.value) return;
    if (casting.value) shade.draw(renderer);
    shared.reflectedFloor!.value = null;
    shared.pass!.value = 1;
    floor.visible = false;
    if (mirrorCamera(apertureCamera, virtual, origin, up)) {
      renderer.setRenderTarget(reflection);
      renderer.render(hall, virtual);
    }
    shared.reflectedFloor!.value = reflection.texture;
    shared.pass!.value = 0;
    floor.visible = true;
    renderer.setRenderTarget(image);
    renderer.render(hall, apertureCamera);
    floor.visible = false;
    shared.reflectedFloor!.value = null;
  }
  function prime(renderer: T.WebGLRenderer) {
    const last = renderer.getRenderTarget();
    renderer.initRenderTarget(image);
    shade.draw(renderer);
    renderer.setRenderTarget(last);
  }
  return { mesh, tread, clothing, advance, capture, exposed, prime };
}
