import * as T from 'three';
import {
  collector,
  pivot,
  imageDistance,
  pilot,
  moon,
  optics,
  magnification,
  pupil,
  obliquity,
  tangent,
} from './eclipse.ts';

// Unfold the two segments about the plane of the mirror. A single
// depth map can then register both silhouettes in the same coordinates.
export function projectionShadows(person: T.Group) {
  const size = 1024;
  const depth = new T.DepthTexture(size, size);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const map = new T.WebGLRenderTarget(size, size, { depthTexture: depth, format: T.RedFormat });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(7.5, 1, 1, 40);
  camera.position.copy(pupil);
  camera.lookAt(0, 0, optics.z);
  camera.updateMatrixWorld();
  const matrix = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  const flip = new T.Matrix4().makeScale(1, -1, 1);
  const copies = person.children.map((part) => {
    const mesh = new T.InstancedMesh((part as T.Mesh).geometry, material, 2);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const matrix2 = new T.Matrix4();
  function update(renderer: T.WebGLRenderer) {
    person.updateMatrixWorld(true);
    copies.forEach((mesh, i) => {
      const part = person.children[i]!;
      mesh.setMatrixAt(0, part.matrixWorld);
      mesh.setMatrixAt(1, matrix2.multiplyMatrices(flip, part.matrixWorld));
      mesh.instanceMatrix.needsUpdate = true;
    });
    renderer.setRenderTarget(map);
    renderer.render(scene, camera);
  }
  return { depth, matrix, update };
}

export const photosphere = `
const float solarTangent=${tangent};
const vec2 moonPosition=vec2(${moon.u},${moon.v});
const float lunarRadius=${moon.radius};
const vec3 across=vec3(1.,-.62,0.)/${obliquity};
const vec3 toSun=vec3(.62,1.,0.)/${obliquity};

float solarDisc(vec2 uv,float blur){
  float r=length(uv);
  float limit=max(r-1.,lunarRadius-length(uv-moonPosition));
  float mu=sqrt(max(0.,1.-r*r));
  return (1.-smoothstep(-blur,blur,limit))*(.4+.6*mu);
}
float solarRadiance(vec3 direction,float blur){
  if(dot(direction,toSun)<.99)return 0.;
  return solarDisc(vec2(dot(direction,across),direction.z)/solarTangent,blur);
}
`;

export const instrument =
  photosphere +
  `
uniform vec4 eclipse;
uniform highp sampler2DShadow projectionDepth;
uniform mat4 projectionVP;
const vec3 pupil=vec3(${pupil.x},${pupil.y},${pupil.z});
const float pupilRadius=${(optics.objective * 0.5) / magnification};
const float field=${magnification * tangent};
const float bore=${optics.perforation};
const float pitchAngle=${(2 * Math.PI) / optics.blades};
// Signed distance to the nearest supporting line of the diaphragm.
float stopCoordinate(vec2 q){
  float phase=atan(q.y,q.x+.0000001);
  return length(q)*cos(phase-pitchAngle*round(phase/pitchAngle));
}
// Blade j occupies n_j.q >= a and n_(j+1).q < a. Neighbouring
// blades slide along their common seam without changing shape.
vec3 bladeMetal(vec2 q,float a){
  float phase=atan(q.y,q.x+.0000001);
  float j=floor((phase+acos(clamp(a/max(length(q),.00001),0.,1.)))/pitchAngle);
  float angle=(j+.5)*pitchAngle;
  vec2 axis=vec2(cos(angle),sin(angle));
  vec2 along=vec2(axis.y,-axis.x);
  vec2 local=vec2(dot(q,axis)-a/cos(.5*pitchAngle),dot(q,along));
  float seam=sin(.5*pitchAngle)*local.y-abs(local.x)*cos(.5*pitchAngle);
  float edge=smoothstep(.002,.021,seam);
  float brush=noise(local*vec2(180.,12.));
  return vec3(.034,.031,.026)*(.62+.16*cos(j*pitchAngle*5.)+.16*brush)*(.34+.66*edge);
}
const float pilotCentre=${pilot.middle},pilotPitch=${pilot.pitch},pilotRadius=${pilot.radius};
vec2 pilotHole(vec2 q){
  float index=clamp(floor((q.x-pilotCentre)/pilotPitch+.5),-2.,2.);
  return vec2(pilotCentre+pilotPitch*index,0.);
}

// Limit the reflected shaft at the first face of the turning panel.
// Transform the ray into the carrier frame and intersect its cross-section.
// A grazing ray can pass beside it and continue towards the ceiling.
vec2 panelNormal(){
  float angle=${collector}+eclipse.y*${Math.PI};
  return vec2(cos(angle),sin(angle));
}
bool behindScreen(vec3 x,vec2 slant){
  if(x.y<8.||abs(x.z-focus.y)>${optics.halfSize + 0.1})return false;
  vec2 axis=panelNormal();
  mat2 inverseRotation=mat2(axis.x,-axis.y,axis.y,axis.x);
  vec2 local=inverseRotation*(x.xy-vec2(${pivot.x},${pivot.y}));
  vec2 ray=inverseRotation*vec2(slant.x,-1.);
  vec2 div=1./mix(ray,vec2(.000001),lessThan(abs(ray),vec2(.000001)));
  vec2 halfSize=vec2(.065,${optics.halfSize});
  vec2 a=(-halfSize-local)*div,b=(halfSize-local)*div;
  vec2 lo=min(a,b),hi=max(a,b);
  float near=max(lo.x,lo.y);
  float far=min(hi.x,hi.y);
  return far>max(.025,near)&&abs(x.z-focus.y+slant.y*max(0.,near))<${optics.halfSize};
}

// Each ring has a multiple of six bores. Unwrap the angle to find
// the nearest one. Adjacent camera images have disjoint support.
vec2 holeCentre(vec2 displacement){
  float ring=clamp(floor((length(displacement)-1.44)/${optics.spacing}+.5),0.,4.);
  float angle=6.28318530718/(30.+6.*ring);
  float phi=atan(displacement.y,displacement.x+.0000001);
  float a=angle*floor(phi/angle+.5);
  return (1.44+${optics.spacing}*ring)*vec2(cos(a),sin(a));
}
float pinholeAt(vec3 x,vec2 rel,vec2 hole,float h,float radius,float pixel){
  if(h<.003)return float(distance(rel,hole)<=radius);
  vec2 slopeAt=(hole-rel)/h+slope;
  vec3 direction=normalize(vec3(slopeAt.x,1.,slopeAt.y));
  float scale=h*solarTangent*${obliquity};
  float blur=length(vec2(radius,pixel))/max(.0001,scale);
  if(distance(hole,rel)>scale*1.19+pixel+radius)return 0.;
  // The aperture subtends a solid angle proportional to its projected
  // area and inverse squared distance. Normalize to the visible Sun.
  float omega=radius*radius/(scale*scale*${obliquity});
  float image=solarRadiance(direction,max(.002,blur));
  float blocked=visible(x,5,1.);
  return min(1.,omega/.2696)*image*blocked;
}
float perforations(vec3 x,float pixel){
  vec2 r=x.xz-focus-x.y*slope;
  if(eclipse.z<=0.||abs(length(r)-2.024)>.716)return 0.;
  vec2 hole=holeCentre(r);
  float radius=stopCoordinate(hole);
  float open=smoothstep(radius-bore,radius+bore,${optics.radius}*eclipse.z);
  return open*pinholeAt(x,r,hole,15.-x.y,bore,pixel);
}

float pupilShadow(vec3 at,float h,float softened){
  if(abs(eye.x)>3.||abs(eye.z+7.5)>1.65)return 1.;
  vec4 c=projectionVP*vec4(at,1.);
  vec3 tc=c.xyz/c.w*.5+.5;
  float width=max(.00065,abs(1.-h/17.95)*pupilRadius/(h*.131));
  if(softened<.5)return texture(projectionDepth,vec3(tc.xy,tc.z-.000021));
  float total=0.;
  vec2 o=vec2(1.,0.);
  for(int i=0;i<16;i++){
    o=mat2(-.73737,.67549,-.67549,-.73737)*o;
    total+=texture(projectionDepth,vec3(tc.xy+o*width*sqrt((float(i)+.5)/16.),tc.z-.000021));
  }
  return total*.0625;
}

// Galilean relay. An object at infinity is imaged with angular
// magnification M. All positions are in the unfolded frame, so the floor,
// screen, motes and scattered light sample one and the same bundle.
float projection(vec3 x,float side,float softened){
  if(eclipse.w<=0.||abs(x.z+7.5)>1.95)return 0.;
  vec3 at=vec3(x.x,side*x.y,x.z);
  vec3 r=at-pupil;
  float h=-dot(r,toSun);
  if(h<.20||h>${imageDistance + 0.001})return 0.;
  float size=h*field;
  vec2 uv=-vec2(dot(r,across),r.z)/size;
  if(length(uv)>1.+pupilRadius/size)return 0.;
  float bright=solarDisc(uv,pupilRadius/size);
  if(bright==0.)return 0.;
  if(side<0.){
    vec2 foot=pupil.xz-r.xz*pupil.y/r.y-focus;
    // The projected pupil softens the perimeter of the single mirror.
    float b=max(.0005,pupilRadius*at.y/r.y);
    bright*=.84*(1.-smoothstep(1.2-b,1.2+b,length(foot)));
  }
  float intensity=${(optics.objective * 0.5) ** 2}*eclipse.w/(.2696*(size*size+pupilRadius*pupilRadius));
  return bright*intensity*pupilShadow(at,h,softened);
}
`;
