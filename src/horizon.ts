import * as T from 'three';
import { court } from './courtPlan.ts';
import type { Mason } from './vault.ts';

// In a meridional section every path from the centre of the
// receiving plate to the vertical axis has the same length:
// sqrt(r² + (H-y)²) + r = C. Revolving this parabola about the
// vertical makes a half-ring of cylindrical, inward-going light.
// The centre of the picture is always on the horizon. Higher and
// lower rays sample opposite sides of the very same exposure.
export const belt = { foot: 1.62, top: 7.08, radius: 12, part: 18 };
export const path = belt.radius + Math.hypot(belt.radius, court.height - belt.foot);
export const radiusAt = (y: number) => (path ** 2 - (court.height - y) ** 2) / (2 * path);
export const normalAt = (y: number, angle: number) =>
  new T.Vector3(-Math.sin(angle), (court.height - y) / path, -Math.cos(angle)).normalize();

export function horizon(m: Mason, sides: number) {
  const { x, z, height } = court;
  const { foot, top, radius, part } = belt;
  const outer = radiusAt(top);
  const dark = 0x323336;
  // A low circular foundation and a closed backing. The two
  // radial end cheeks tie into the straight walls by the doors.
  for (const [r, a, b, c] of [
    [radius, 0, foot, 0x897e70],
    [outer, top, height + 0.4, dark],
    [radius - 0.028, foot - 0.047, foot, dark],
  ] as const) {
    const wall = new T.CylinderGeometry(r, r, b - a, sides, 1, true, -Math.PI / 2, Math.PI);
    m.add(wall, x, (a + b) * 0.5, z, c);
  }
  for (const s of [-1, 1]) {
    m.box(
      x + s * 0.5 * (radius + outer + 0.08),
      height * 0.5,
      z - 0.025,
      outer + 0.08 - radius,
      height,
      0.05,
      dark,
    );
  }
  // Sample the profile along the height, and use analytic normals.
  const around = 2 * sides,
    up = 48;
  const mirror = new T.PlaneGeometry(1, 1, around, up);
  for (let j = 0; j <= up; j++) {
    const y = T.MathUtils.lerp(foot, top, j / up),
      r = radiusAt(y);
    for (let i = 0; i <= around; i++) {
      const a = (i / around - 0.5) * Math.PI;
      const n = normalAt(y, a);
      const k = j * (around + 1) + i;
      mirror.attributes.position!.setXYZ(k, r * Math.sin(a), y, r * Math.cos(a));
      mirror.attributes.normal!.setXYZ(k, n.x, n.y, n.z);
    }
  }
  m.add(mirror, x, 0, z, 0x2a2928, part);
}

// A continuous conical soffit surrounds the disc. Its angle is
// shallower than the line from the upper edge of the mirror to
// the nearest edge of the disc. The wall can see the entire image.
export const roof = { radius: 5.56, grade: 0.395, outer: 14, colour: 0xc2b8a6 };
export const roofY = (r: number) => court.height - Math.max(0, r - roof.radius) * roof.grade;
export const outerRadius = radiusAt(belt.top);

export const polish = `
const float highRadius=${outerRadius};
const float horizonHeight=${belt.top};
const float equalLength=${path};
const float roofGrade=${roof.grade};
const float ledge=${roof.radius};

float panel(float a,float aa,float halfJoint){
  float seam=abs(fract(a+.5)-.5);
  return min(1.,2.*halfJoint/max(.00001,aa))*(1.-smoothstep(halfJoint,halfJoint+max(.00001,aa)*.6,seam));
}
float facets(vec3 site,float blur){
  float a=atan(site.x,site.z)*15.2788745;
  float aa=blur/length(site.xz)*15.2788745;
  float edge=panel(a,aa,.009);
  return 1.-edge*.72;
}
// Clockwise and anticlockwise rays see the same silvered azimuth
// panels. Compute the first exit of an upward ray inside the court.
// The bell-shaped end faces a squared-off entrance half. Its straight
// walls, cheeks and soffit can be reached from inside the silver.
float limitOfRoom(vec3 site,vec3 ray,out int kind){
  float dy=max(.00001,ray.y);
  float limit=(screenHeight-site.y)/dy;
  kind=4;
  if(length(site.xz+ray.xz*limit)>ledge){
    float width=ledge+(screenHeight-site.y)/roofGrade;
    float rate=dy/roofGrade;
    float a=dot(ray.xz,ray.xz)-rate*rate;
    float b=dot(site.xz,ray.xz)+rate*width;
    float c=dot(site.xz,site.xz)-width*width;
    limit=-c/max(.000001,b+sqrt(max(0.,b*b-a*c)));
    kind=8;
  }
  float radialSpeed2=dot(ray.xz,ray.xz);
  float radial=dot(ray.xz,site.xz);
  float c=dot(site.xz,site.xz)-highRadius*highRadius;
  float rim=(-radial+sqrt(max(0.,radial*radial-radialSpeed2*c)))/max(radialSpeed2,1.e-10);
  if(radialSpeed2>1.e-9&&rim<limit&&site.z+ray.z*rim>0.){
    limit=rim; kind=0;
  }
  if(ray.z<-.00001){
    float end=-site.z/ray.z;
    if(limit>end){
      float cheek=abs(site.x+end*ray.x);
      float side=(12.-sign(ray.x)*site.x)/max(.00001,abs(ray.x));
      float back=end-12./ray.z;
      float wall=cheek>12.?end:min(back,side);
      if(wall<limit){limit=wall;kind=0;}
    }
  }
  float upper=min(limit,(horizonHeight-site.y)/dy);
  if(ray.z<-.00001)upper=min(upper,-site.z/ray.z);
  if(upper>.0001){
    vec3 last=site+upper*ray;
    float h=screenHeight-last.y;
    float r=.5*(equalLength-h*h/equalLength);
    if(dot(last.xz,last.xz)>r*r){
      // In each horizontal plane the room is convex. Along an
      // upward ray r(y)-|xz| is concave, with a unique next zero.
      float lo=0.,hi=upper;
      for(int i=0;i<16;i++){
        float t=.5*(lo+hi);
        vec3 p=site+ray*t;
        float v=screenHeight-p.y;
        float radius=.5*(equalLength-v*v/equalLength);
        if(dot(p.xz,p.xz)<radius*radius)lo=t;else hi=t;
      }
      limit=.5*(lo+hi);kind=${belt.part};
    }
  }
  return limit;
}
vec3 coating(vec3 site,vec3 normal,vec3 eyeDir){
  float f=.235+.70*pow(1.-clamp(dot(eyeDir,normal),.0,1.),5.);
  return vec3(.96,.977,1.)*f;
}
// Apply only the achromatic roughness and material properties of
// the wall. The same receiving plate is sampled after every turn.
vec3 anamorph(vec3 site,vec3 normal,vec3 eyeDir,vec3 base){
  vec3 radiance=base;
  vec3 transmission=vec3(1.);
  float a=atan(site.x,site.z)*15.2788745;
  float aa=max(.0001,fwidth(a));
  float edge=panel(a,aa,.005);
  float path=0.;
  float pixel=0.;
  for(int bounce=0;bounce<4;bounce++){
    transmission*=coating(site,normal,eyeDir);
    vec3 ray=reflect(-eyeDir,normal);
    int kind;
    float travel=limitOfRoom(site,ray,kind);
    site+=travel*ray;
    path+=travel;
    transmission*=clearPath(travel);
    vec2 spread=fwidth(site.xz);
    if(bounce==0)pixel=max(spread.x,spread.y);
    float width=max(.0001,max(pixel,path*.006*sqrt(float(bounce+1))));
    float r=length(site.xz);
    if(kind==${belt.part}){
      normal=normalize(vec3(-site.x/r,(screenHeight-site.y)/equalLength,-site.z/r));
      eyeDir=-ray;
      radiance+=transmission*roomLight(site,normal)*vec3(.029,.026,.025);
      continue;
    }
    vec3 normalThere;
    vec3 diffuse;
    vec3 screen=vec3(0.);
    if(kind==4){
      normalThere=vec3(0.,-1.,0.);
      diffuse=vec3(.799,.791,.753);
      float lod=clamp(log2(width*1024./(2.*fieldRadius)),0.,9.);
      vec2 uv=.5+site.xz/(2.*fieldRadius);
      screen=textureLod(exposureMap,uv,lod).rgb*aperturePower;
    }else if(kind==8){
      normalThere=normalize(vec3(-roofGrade*site.x/r,-1.,-roofGrade*site.z/r));
      diffuse=vec3(${new T.Color(roof.colour).toArray().join(',')})*facets(site,width);
    }else{
      normalThere=site.z>.01?-normalize(vec3(site.x,0.,site.z)):
        (abs(site.x)>11.98&&site.z<0.?vec3(-sign(site.x),0.,0.):vec3(0.,0.,1.));
      diffuse=site.z>.01?vec3(.031,.033,.036):vec3(.49,.43,.36);
    }
    radiance+=transmission*(diffuse*roomLight(site,normalThere)+screen);
    break;
  }
  float rebate=panel(a,aa,.019);
  return radiance*(1.-.94*edge)*(1.-.17*rebate);
}
`;
