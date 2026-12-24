import { stroke } from './drive.ts';
import { domeMouth } from './westPlan.ts';
import { pencil } from './pencil.ts';
import { delivered, duct } from './relay.ts';
import { goldLight } from './guides.ts';
import { dry, extinction } from './transport.ts';
import { finishes } from './finishes.ts';
import * as T from 'three';
import { thresholds, crosses } from './route.ts';
import { Mason } from './vault.ts';
import { vertexShader } from './light.ts';
import {
  centre,
  emitter,
  receiver,
  minor,
  major,
  lampRadius,
  globeRadius,
  range,
  spread,
  normal,
  mirrorPoint,
  apertureCount,
  divergence,
  reflectAt,
  drum,
} from './ellipse.ts';

const stone = 0x938776,
  brass = 0xbc8040,
  iron = 0x343338;
const metal = 1,
  mirror = 3,
  lamp = 4,
  globe = 5;
const V = T.Vector3;

// The concave face is a segment of a prolate ellipsoid. Build the backing
// ribs from the same surface parametrisation as the silver coating.
function strip(shift: number, offset: number, width: number) {
  const positions = [],
    normals = [],
    indices = [];
  const m = 280,
    n = 36;
  for (let i = 0; i <= m; i++) {
    const u = ((2 * i) / m - 1) * range;
    for (let j = 0; j <= n; j++) {
      const v = offset + ((2 * j) / n - 1) * width;
      const p = mirrorPoint(u, v);
      const outward = normal(p);
      const a = i * (n + 1) + j;
      positions.push(...p.addScaledVector(outward, shift).toArray());
      normals.push(...outward.negate().toArray());
      if (i < m && j < n) indices.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function alcove(material: T.Material) {
  const m = new Mason(),
    f = new Mason();
  f.slab(-28, -57, 22, 30, 0x585554);
  f.slab(-14.5, -57, 5, 4.4);
  // A continuous pressure plate carries a glass spine. Leave the duct
  // exposed through the centre so the strands reach the head in view.
  const [tx, tz, tw, td] = thresholds.mirror;
  for (const s of [-1, 1]) m.tread([tx, tz + (s * (td + 0.4)) / 2, tw, (td - 0.4) / 2], 1, false);
  m.box(-14.5, 4.15, -57, 5, 0.3, 4.4, iron);
  m.box(-28, 12.12, -57, 22, 0.24, 30, iron);
  m.box(-39.12, 6, -57, 0.24, 12, 30, stone);
  m.box(-16.88, 8, -57, 0.24, 8, 30, stone);
  for (const s of [-1, 1]) {
    m.box(-16.88, 2, -57 + s * 8.6, 0.24, 4, 12.8, stone);
    m.box(-14.5, 2, -57 + s * 2.35, 5, 4, 0.3, stone);
    m.box(-14.5, 0.14, -57 + s * 2.13, 5, 0.28, 0.14, iron);
    m.box(-14.5, 0.28, -57 + s * 2.13, 5, 0.014, 0.078, brass, metal);
    if (s < 0) m.box(-28, 6, -72.1, 22, 12, 0.2, stone);
    else {
      const { x, z, half, height } = domeMouth;
      m.box(x, (12 + height) / 2, z + 0.1, 22, 12 - height, 0.2, stone);
      for (const side of [-1, 1])
        m.box(x + (side * (11 + half)) / 2, height / 2, z + 0.1, 11 - half, height, 0.2, stone);
    }
    for (let i = 0; i < 17; i++) {
      const z = -57 + (i - 8) * 1.76;
      if (s > 0 && Math.abs(z + 57) < 2.3) continue;
      m.box(-28 + s * 10.91, 6, z, 0.18, 12, 0.41, iron);
      m.box(-28 + s * 10.824, 6, z, 0.034, 12, 0.066, brass, metal);
    }
    // Suspended mirror and deep rolled edge.
    m.add(strip(0.02, s * (spread + 0.014), 0.018), 0, 0, 0, brass, metal);
    m.add(strip(0.036, s * (spread + 0.046), 0.022), 0, 0, 0, iron, metal);
    for (const u of [-1.34, -0.88, -0.43, 0, 0.43, 0.88, 1.34]) {
      const p = mirrorPoint(u, s * (spread + 0.036));
      m.tube(p, new V(p.x, 12, p.z), 0.067, iron);
      m.tube(p, new V(p.x, p.y + 0.18, p.z), 0.096, brass);
    }
  }
  m.add(strip(0, 0, spread), 0, 0, 0, 0xe3e6ee, mirror);
  m.add(strip(0.091, 0, spread + 0.06), 0, 0, 0, iron, metal);
  for (const p of [emitter, receiver]) {
    const radius = p === emitter ? lampRadius : globeRadius;
    const at = (y: number) => new V(p.x, y, p.z);
    m.tube(at(0.005), at(0.16), 0.62, iron, metal, 80);
    m.tube(at(0.15), at(0.19), 0.56, brass, metal, 80);
    m.tube(at(0.18), at(0.39), 0.34, iron, metal, 80);
    m.tube(at(0.38), at(0.42), 0.355, brass, metal, 80);
    m.add(
      new T.SphereGeometry(radius, 112, 64),
      p.x,
      p.y,
      p.z,
      p === emitter ? 0x9e6936 : 0xf8ebd3,
      p === emitter ? lamp : globe,
    );
    if (p === emitter) {
      for (const s of [-1, 1]) {
        const end = (t: number) => new V(p.x + s * t, p.y, p.z);
        // The two bearing housings sit flush with the fixed cradle.
        m.tube(end(0.255), end(0.383), 0.238, iron, metal, 64);
        m.tube(end(0.372), end(0.39), 0.216, brass, metal, 64);
        m.tube(end(0.389), end(0.403), 0.19, iron, metal, 64);
        m.tube(end(0.403), end(0.41), 0.084, brass, metal, 64);
        m.box(p.x + s * 0.31, 0.408, p.z, 0.135, 0.446, 0.423, iron, metal);
      }
    }
  }
  return { structure: m.mesh(material), floor: f.mesh(material) };
}

const vector = (v: T.Vector3) =>
  'vec3(' +
  v
    .toArray()
    .map((x) => x.toFixed(5))
    .join(',') +
  ')';
const fragment =
  extinction +
  goldLight +
  duct +
  `
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
uniform vec3 eye;
uniform mat4 projectionMatrix;
uniform sampler2D grain,reflectedFloor;
uniform int pass;
uniform float flux,received,jetFlux,heading;
uniform vec4 spots[${apertureCount}];
uniform vec2 interruption[${apertureCount}];
const vec3 source=${vector(emitter)};
const vec3 target=${vector(receiver)};

const vec3 ambient=vec3(.043,.056,.076);
const float sourceR=${lampRadius};
const float targetR=${globeRadius};
const float pathLength=${(2 * major).toFixed(2)};

${finishes}
float hash(vec2 q){return texture2D(grain,q/512.).r-.5;}
float bell(float r,float w){return exp(-r*r/(w*w));}
float irradiance(vec3 at,vec3 q,vec3 normal,float r){
  vec3 d=at-q;
  return clearPath(length(d))*max(0.,dot(normal,normalize(d)))*r*r/(r*r+dot(d,d));
}

vec3 stone(vec3 q,vec3 nn,vec3 view,int kind,vec3 base){
  vec2 uv=abs(nn.y)>.68?q.xz:abs(nn.x)>.68?q.zy:q.xy;
  Finish finish=Finish(vec3(1.),0.,.6,0.);
  if(kind==0||kind==2)finish=limestone(uv,vec2(2.,1.5),kind==2?.96:.17,1.);
  if(kind==1||kind==4)finish=bronze(uv);
  nn=relief(q,nn,finish.height);
  base*=finish.colour;
  float occ=nn.y>.64?.31+.69*smoothstep(.02,.53,length(q.xz-eye.xz)):.36+.64*smoothstep(0.,1.28,q.y);
  vec3 light=ambient*(.085+.93*flux);
  light+=sodium*(1.75*flux*irradiance(source,q,nn,2.4)+3.14*received*irradiance(target,q,nn,2.7));
  // Only illuminated patches of the imperfect silver scatter light.
  for(int i=0;i<${apertureCount};i++){
    vec3 at=spots[i].xyz;
    float leg=distance(at,source);
    float lit=interruption[i].x<leg?interruption[i].y:1.;
    light+=sodium*spots[i].w*lit*clearPath(leg)*.081*irradiance(at,q,nn,3.8);
  }
  light+=sodium*jetFlux*.57*irradiance(vec3(-11.,2.7,-57.),q,nn,3.8);
  vec3 colour=base*light*occ;
  if(kind==1){
    vec3 incoming=normalize(target-q);
    float falloff=4./(4.+dot(q-target,q-target));
    colour+=base*sodium*received*falloff*glossLobe(nn,view,incoming,.44);
  }
  if(kind==1||kind==4)colour+=light*(.16+.42*flux)*pow(1.-abs(dot(view,nn)),3.);
  return colour;
}

vec3 lampSurface(vec3 q,vec3 view){
  vec3 dir=normalize(q-source);
  vec3 colour=stone(q,dir,view,4,vec3(.42,.18,.072));
  // A recessed porcelain window follows the row of stops around the
  // brass drum. Light leaking through this cover makes the lamp legible.
  float belt=abs(dir.x);
  float rim=bell(belt-.235,.018)+bell(belt-.315,.013);
  float cover=1.-smoothstep(.17,.18,belt);
  float lit=flux*(.83+.17*cos(32.*dir.x));
  colour+=sodium*(lit*(.39*cover+.084)+.085*rim*flux);
  colour+=sodium*lit*.5*pow(1.-abs(dot(view,dir)),2.);
  for(int i=0;i<${apertureCount};i++){
    vec3 outDir=normalize(spots[i].xyz-source);
    float d=distance(outDir,dir);
    colour*=.16+.84*smoothstep(.072,.095,d);
    colour+=sodium*(.22*flux*bell(d-.087,.012)+spots[i].w*(29.*bell(d,.04)+1.52*bell(d,.137)));
  }
  return colour;
}
vec3 glass(vec3 q,vec3 view){
  vec3 dir=normalize(q-target);
  vec3 colour=stone(q,dir,view,5,vec3(.38,.34,.29));
  colour+=vec3(.15,.16,.17)*received*pow(1.-abs(dot(dir,view)),2.);
  float light=0.;
  for(int i=0;i<${apertureCount};i++){
    vec3 normal=normalize(spots[i].xyz-target);
    float d=distance(normal,dir);
    light+=.91*clearPath(pathLength-targetR)*spots[i].w*interruption[i].y*(9.*bell(d,.054)+.33*bell(d,.18)+.075*bell(d,.66));
  }
  return colour+sodium*light+sodium*received*.113;
}

${pencil}
vec3 atmosphere(vec3 ro,vec3 rd,float limit){
  if(flux<.0001)return vec3(0.);
  float nearX=ro.x-source.x,farX=nearX+rd.x*limit;
  float lo=min(nearX,farX),hi=max(nearX,farX);
  float sum=0.;
  for(int i=0;i<${apertureCount};i++){
    float power=spots[i].w;
    if(power<=0.)continue;
    vec3 mid=spots[i].xyz;
    float a=length(mid-source),b=pathLength-a;
    // Bound the entire diverging fan, including the lateral sweep
    // of each aperture, on both sides of the reflection.
    float skew=mid.x-source.x;
    float radius=3.61*(.008*max(1.,b/a)+${divergence}*a);
    if(hi<min(0.,skew)-radius||lo>max(0.,skew)+radius)continue;
    vec2 block=interruption[i];
    float slope=${divergence};
    float ca=dot(normalize(mid-source),rd);
    float incoming=power*2.8*(.91+.88*pow(max(0.,-ca),5.));
    float cb=dot(normalize(mid-target),rd);
    float returned=power*2.8*.91*(.81+.88*pow(max(0.,cb),5.));
    sum+=pencil(ro,rd,limit,source,(mid-source)/a,vec2(sourceR,a),.008,slope,incoming*block.y,false);
    sum+=pencil(ro,rd,limit,target,(mid-target)/b,vec2(targetR,b),.008*b/a,slope*a/b,returned*block.y,true);
    if(block.y<1.){
      sum+=pencil(ro,rd,limit,source,(mid-source)/a,vec2(sourceR,min(a,block.x)),.008,slope,incoming*(1.-block.y),false);
      if(block.x>a)
        sum+=pencil(ro,rd,limit,target,(mid-target)/b,vec2(pathLength-block.x,b),.008*b/a,slope*a/b,returned*(1.-block.y),true);
    }
  }
  return sodium*sum;
}
float sphere(vec3 q,vec3 d,vec3 at,float radius){
  vec3 v=q-at;
  float k=dot(d,v);
  float det=k*k-dot(v,v)+radius*radius;
  return det<0.?1.e4:-k-sqrt(det);
}
float box(vec3 q,vec3 d,vec3 origin,vec3 extent){
  vec3 inv=mix(vec3(-1.),vec3(1.),greaterThanEqual(d,vec3(0.)))/max(abs(d),vec3(.0000001));
  vec3 a=(origin-q)*inv;
  vec3 b=extent*abs(inv);
  vec3 lo=a-b,hi=a+b;
  float near=max(lo.x,max(lo.y,lo.z));
  return near>0.&&near<min(hi.x,min(hi.y,hi.z))?near:1.e4;
}

// Trace the second leg from the actual curved silver surface. Intersect
// the enclosing stone, the two foci and the visitor's coat and square mask.
vec3 reflected(vec3 q,vec3 d){
  // The reflecting patch lies inside this chamber. Take the positive
  // exit along each axis and leave parallel faces at infinity. Adding
  // epsilon to a signed slope can send a grazing ray behind the eye.
  vec3 room=vec3(11.,6.,15.);
  vec3 gap=room-sign(d)*(q-vec3(-28.,6.,-57.));
  vec3 t=gap/max(abs(d),vec3(.0000001));
  float farClip=min(t.x,min(t.y,t.z));
  vec3 nn=-sign(d)*step(t,vec3(farClip));
  vec3 hit=q+d*farClip;
  vec3 colour=stone(hit,nn,-d,nn.y>.6?2:0,nn.y>.6?vec3(.088):vec3(.276,.245,.21));
  if(abs(nn.x)>.8){
    float rib=abs(fract((hit.z+57.)/1.76+.5)-.5);
    colour*=.22+.78*smoothstep(.10,.12,rib);
  }
  if(nn.z<-.9&&abs(hit.x+28.)<1.6&&hit.y<3.26)colour*=.11;
  float right=sphere(q,d,target,targetR),left=sphere(q,d,source,sourceR);
  if(left>0.&&left<farClip){farClip=left;colour=lampSurface(q+d*left,-d);}
  if(right>0.&&right<farClip){farClip=right;colour=glass(q+d*right,-d);}
  mat2 rotate=mat2(cos(heading),sin(heading),-sin(heading),cos(heading));
  vec3 local=q-vec3(eye.x,0.,eye.z);
  local.xz=rotate*local.xz;
  vec3 ray=d;ray.xz=rotate*ray.xz;
  float face=box(local,ray,vec3(0.,1.63,-.02),vec3(.215,.215,.19));
  float body=box(local,ray,vec3(0.,.73,0.),vec3(.28,.725,.18));
  if(face<farClip){farClip=face;colour=sodium*(.013+.18*flux);}
  if(body<farClip){farClip=body;colour=vec3(.004);}
  return colour*clearPath(farClip)+atmosphere(q,d,farClip);
}
void main(){
  vec3 view=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  float dist=length(ro-p);
  vec3 nn=normalize(n)*(gl_FrontFacing?1.:-1.);
  int kind=int(surface.w+.5);
  if(kind==11)kind=1;
  vec3 colour=stone(p,nn,view,kind,surface.rgb);
  if(kind==3){
    vec3 radial=(p-${vector(centre)})/vec3(${minor * minor},${minor * minor},${major * major});
    vec3 d=reflect(-view,normalize(radial));
    colour=reflected(p,d)*vec3(.89,.91,.93);
    for(int i=0;i<${apertureCount};i++){
      float r=distance(p,spots[i].xyz);
      float size=${divergence}*distance(spots[i].xyz,source);
      float before=interruption[i].x<distance(spots[i].xyz,source)?interruption[i].y:1.;
      colour+=sodium*spots[i].w*clearPath(distance(p,source))*before*(1.62*bell(r,size)+.125*bell(r,size*2.85));
    }
  }
  if(kind==4)colour=lampSurface(p,view);
  if(kind==5)colour=glass(p,view);
  if(kind==2){
    vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
    vec2 uv=.5+.5*clip.xy/clip.w;
    uv.x=1.-uv.x;
    vec3 image=textureLod(reflectedFloor,uv+vec2(.002,.011)*hash(p.xz*32.),1.6).rgb;
    colour=mix(underGlass(p,view,colour),image,.044+.44*pow(1.-abs(view.y),5.));
  }
  colour=mix(ambient*(.031+.15*flux),colour,clearPath(dist));
  colour+=atmosphere(ro,-view,dist);
  gl_FragColor=vec4(colour,1.);
}`;

export function reflector(
  uniforms: Record<string, T.IUniform>,
  person: T.Group,
  jetState: T.IUniform<T.Vector4[]>,
) {
  const spots = Array.from({ length: apertureCount }, () => new T.Vector4());
  const interruption = Array.from({ length: apertureCount }, () => new T.Vector2());
  const flux = { value: 0 },
    received = { value: 0 },
    heading = { value: 0 };
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: fragment,
    uniforms: {
      ...uniforms,
      jetState,
      flux,
      received,
      heading,
      spots: { value: spots },
      interruption: { value: interruption },
    },
    side: T.DoubleSide,
  });
  const { structure, floor } = alcove(material);
  const group = new T.Group();
  group.add(structure, floor);
  const ray = new T.Raycaster();
  const bounds = new T.Box3(),
    envelope = new T.Box3();
  const rayCount = 128;
  const pattern = Array.from({ length: rayCount }, (_, i) => {
    const a = 2.39996323 * i;
    const r = divergence * Math.sqrt(-Math.log(1 - (i + 0.5) / rayCount));
    return new T.Vector2(r * Math.cos(a), r * Math.sin(a));
  });
  function visibility(angle: number, phi: number, central: ReturnType<typeof reflectAt>, out: T.Vector2) {
    out.set(2 * major, 1);
    if (bounds.isEmpty()) return;
    // The scattering cone may be well off centre. Test both arms
    // against the current pose before resolving individual sample rays.
    envelope.copy(bounds).expandByScalar(4 * divergence * central.distance);
    ray.set(emitter, central.incoming);
    const incident = ray.ray.intersectsBox(envelope);
    ray.set(central.at, central.outgoing);
    if (!incident && !ray.ray.intersectsBox(envelope)) return;
    let count = 0,
      total = 0;
    for (const delta of pattern) {
      const { at, distance, incoming, outgoing } = reflectAt(angle, phi, delta.x, delta.y);
      ray.set(emitter, incoming);
      ray.near = lampRadius;
      ray.far = distance;
      const before = ray.ray.intersectsBox(bounds) && ray.intersectObject(person)[0];
      if (before) {
        count++;
        total += before.distance;
        continue;
      }
      ray.set(at, outgoing);
      ray.near = 0;
      ray.far = 2 * major - distance - globeRadius;
      const after = ray.ray.intersectsBox(bounds) && ray.intersectObject(person)[0];
      if (after) {
        count++;
        total += distance + after.distance;
      }
    }
    if (count) out.set(total / count, 1 - count / pattern.length);
  }
  // The supply tread cracks the leading port of the sleeve. The
  // second tread opens the rest. The pilot still goes dark whenever
  // its stream is cut or before water reaches the receiving bell.
  let pilot = -1,
    elapsed = -1;
  function advance(dt: number, x: number, z: number) {
    if (pilot < 0 && crosses(x, z, thresholds.supply)) pilot = 0;
    if (pilot >= 0) pilot += dt;
    if (elapsed < 0 && (crosses(x, z, thresholds.mirror) || crosses(x, z, thresholds.southMirror)))
      elapsed = 0;
    if (elapsed >= 0) elapsed += dt;
  }
  function prepare() {
    heading.value = person.rotation.y;
    person.updateMatrixWorld(true);
    bounds.setFromObject(person);
    let total = 0,
      light = 0;
    for (let i = 0; i < spots.length; i++) {
      const { angle, phi, power: opening } = drum(elapsed, i);
      const sleeve = i === 3 ? Math.max(opening, stroke(pilot, 1, 1.4, 0.22)) : opening;
      const power = delivered(i, jetState.value[i]!.w, sleeve);
      const central = reflectAt(angle, phi);
      const { at } = central;
      spots[i]!.set(at.x, at.y, at.z, power);
      const sample = interruption[i]!;
      if (power > 0) visibility(angle, phi, central, sample);
      else sample.set(2 * major, 1);
      total += power;
      light += power * sample.y;
    }
    flux.value = total / spots.length;
    received.value = (0.91 * Math.exp(-dry * (2 * major - globeRadius)) * light) / spots.length;
  }
  return { group, floor, material, advance, prepare, received };
}
