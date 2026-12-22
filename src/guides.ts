import * as T from 'three';
import { arches, internalPath, stream, span, launchHeight, cutDuration, nozzleRadius } from './jet.ts';
import type { Mason } from './vault.ts';

const V = T.Vector3;
const metal = 1,
  iron = 0x2a2927,
  gold = 0xcd8b49;
export function plumbing(m: Mason) {
  // A pair of headers outside the dry centre aisle. The receiving mouths
  // are tangent to the jets, just as the nozzles are.
  for (const s of [-1, 1]) {
    const x = (s * span) / 2;
    m.box(x, 0.12, -57, 0.86, 0.24, 7.36, 0x35312d);
    m.tube(new V(x, 0.23, -60.72), new V(x, 0.23, -53.28), 0.16, iron);
    for (const { z, rise } of arches) {
      const { tangent } = stream(rise).section(s === 1 ? 1 : 0);
      const axis = (t: number) => new V(x + t * s * tangent.x, launchHeight + t * s * tangent.y, z);
      m.tube(axis(0), axis(0.35), 0.118, iron);
      if (s > 0) {
        const bell = new T.CylinderGeometry(0.235, 0.121, 0.19, 48, 1, true);
        const mid = axis(0.072);
        bell.applyQuaternion(
          new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), new V(-tangent.x, -tangent.y, 0)),
        );
        m.add(bell, mid.x, mid.y, z, 0x936332, metal);
        const lip = axis(-0.02);
        const rim = new T.TorusGeometry(0.23, 0.013, 8, 48);
        rim.applyQuaternion(
          new T.Quaternion().setFromUnitVectors(new V(0, 0, 1), new V(-tangent.x, -tangent.y, 0)),
        );
        m.add(rim, lip.x, lip.y, z, gold, metal);
      }
      m.tube(axis(0.028), axis(0.21), 0.126, gold);
      m.tube(axis(0.16), axis(0.173), 0.132, iron);
      m.tube(axis(0), axis(0.049), 0.091, gold);
      m.tube(axis(-0.003), axis(0.003), 0.063, 0x110e0c);
    }
  }
}

export const goldLight = `
uniform float pipes;
const vec3 sodium=vec3(1.,.452,.064);
uniform vec4 jetState[9];
const float gapLength=${cutDuration};
bool hasWater(vec4 jet,float age){
  return pipes>=jet.x+age && (jet.z<age || jet.z>=age+gapLength);
}
`;

const glassVertex =
  goldLight +
  `
attribute vec4 parcel;
varying vec3 world,radial;
varying vec4 phase;
void main(){
  phase=parcel;
  radial=normal;
  world=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const glassFragment =
  goldLight +
  `
uniform float seconds;
uniform sampler2D grain;
varying vec3 world,radial;
varying vec4 phase;
void main(){
  vec4 jet=jetState[int(phase.w+.5)];
  float age=phase.x,birth=pipes-age-jet.x;
  if(!hasWater(jet,age))discard;
  float power=jet.w;
  float cut=jet.z-age;
  float lip=min(birth,min(abs(cut),abs(cut-gapLength)));
  vec3 n=normalize(radial);
  vec3 v=normalize(cameraPosition-world);
  float incidence=max(0.,dot(n,v));
  float fresnel=.0204+.9796*pow(1.-incidence,5.);
  float phaseNoise=texture2D(grain,vec2(phase.y*28.,birth*12.)/512.).r;
  float ripple=texture2D(grain,vec2(phase.y*7.+phaseNoise*.14,birth*28.)/512.).r;
  vec3 ray=reflect(-v,n);
  float stripe=pow(abs(ray.z),10.)*.44+pow(abs(ray.y),16.)*.18;
  float sparkle=smoothstep(.57,.84,ripple*.58+phaseNoise*.42);
  if(lip<.029 && lip<phaseNoise*.018+ripple*.01) discard;
  float glitter=.27+.36*ripple+.28*phaseNoise+sparkle;
  // Advect surface texture by release time. Fine entrained bubbles
  // follow the water and slow as they approach the apex.
  float bubbles=smoothstep(.71,.91,texture2D(grain,vec2(birth*33.,phase.y*4.)/512.).r);
  glitter+=bubbles*(.3+.67*phaseNoise);
  float falloff=exp(-length(cameraPosition-world)*.044);
  // Cool grazing reflections from the two ports leading to the rain vault.
  float sky=pow(abs(ray.z),9.)+.36*pow(max(0.,ray.y),5.);
  float rim=pow(1.-incidence,2.);
  vec3 reflected=vec3(.39,.67,.78)*(.056+.67*sky+.25*rim);
  vec3 outLight=(reflected+sodium*power*(.054+.37*stripe))*glitter;
  outLight+=vec3(.30,.60,.78)*(.06+.31*ripple)*exp(-lip*80.);
  float alpha=.31+.69*fresnel;
  gl_FragColor=vec4(outLight*falloff,alpha);
}`;

// Camera-facing ribbons keep the meridional rays resolved below pixel size.
// Centre lines and all reflection vertices are in world coordinates.
const lineVertex =
  goldLight +
  `
attribute vec3 opposite;
attribute vec2 control;
uniform float pixelHeight;
varying float across,weight,power;
varying vec3 world;
void main(){
  world=position;
  vec4 a=viewMatrix*vec4(position,1.);
  vec4 b=viewMatrix*vec4(opposite,1.);
  vec2 dir=normalize(b.xy*a.z-a.xy*b.z+vec2(.0000001));
  float pixels=.016*pixelHeight/max(.05,-a.z);
  across=control.x;
  weight=min(1.,pixels);
  power=jetState[int(control.y+.5)].w;
  a.xy+=vec2(dir.y,-dir.x)*across*.033*max(1.,1./pixels);
  gl_Position=projectionMatrix*a;
}`;
const lineFragment =
  goldLight +
  `
varying float across,weight,power;
varying vec3 world;
void main(){
  float d=distance(world,cameraPosition);
  float shape=exp(-across*across*24.)+.095*exp(-across*across*3.);
  gl_FragColor=vec4(sodium*(weight*power*shape*2.85*exp(-d*.054)),1.);
}`;

function material(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, T.IUniform>,
  glow: boolean,
) {
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    side: glow ? T.DoubleSide : T.FrontSide,
    transparent: true,
    depthWrite: false,
    blending: glow ? T.AdditiveBlending : T.NormalBlending,
  });
  mat.forceSinglePass = true;
  return mat;
}

export function guides(uniforms: Record<string, T.IUniform>) {
  const positions: number[] = [],
    normals: number[] = [],
    parcel: number[] = [],
    faces: number[] = [];
  const ends: number[] = [],
    opposites: number[] = [],
    control: number[] = [],
    indices: number[] = [];
  const nodes = 240,
    sides = 20;
  const rays: number[] = [],
    jetIds: number[] = [];
  arches.forEach(({ rise, z, angle }, index) => {
    const { section, duration } = stream(rise);
    for (let i = 0; i <= nodes; i++) {
      const u = i / nodes;
      const { center, normal, radius } = section(u);
      for (let j = 0; j <= sides; j++) {
        const theta = (Math.PI * 2 * j) / sides;
        const x = normal.x * Math.cos(theta),
          y = normal.y * Math.cos(theta),
          h = Math.sin(theta);
        const first = positions.length / 3,
          second = first + sides + 1;
        positions.push(center.x + radius * x, center.y + radius * y, z + radius * h);
        normals.push(x, y, h);
        parcel.push(u * duration, j / sides, duration, index);
        if (i < nodes && j < sides) faces.push(first, first + 1, second, first + 1, second + 1, second);
      }
    }
    const path = internalPath(rise, angle);
    path.forEach(({ p }, i) => {
      rays.push(p.x, p.y, z);
      jetIds.push(index);
      if (!i) return;
      const prev = path[i - 1]!.p;
      const first = ends.length / 3;
      for (const s of [-1, 1]) {
        ends.push(prev.x, prev.y, z, p.x, p.y, z);
        opposites.push(p.x, p.y, z, prev.x, prev.y, z);
        control.push(s, index, -s, index);
      }
      indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
    });
  });
  const jets = new T.BufferGeometry();
  jets.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  jets.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  jets.setAttribute('parcel', new T.Float32BufferAttribute(parcel, 4));
  jets.setIndex(faces);

  const strands = new T.BufferGeometry();
  strands.setAttribute('position', new T.Float32BufferAttribute(ends, 3));
  strands.setAttribute('opposite', new T.Float32BufferAttribute(opposites, 3));
  strands.setAttribute('control', new T.Float32BufferAttribute(control, 2));
  strands.setIndex(indices);

  const bounces = new T.BufferGeometry();
  bounces.setAttribute('position', new T.Float32BufferAttribute(rays, 3));
  bounces.setAttribute('jetId', new T.Float32BufferAttribute(jetIds, 1));
  const flecks = new T.Points(
    bounces,
    material(
      goldLight +
        `
    attribute float jetId;
    uniform float pixelHeight;
    varying float power;
    void main(){
      vec4 view=viewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(pixelHeight*.062/max(.01,-view.z),2.,24.);
      power=jetState[int(jetId+.5)].w*min(1.,gl_PointSize*.25);
    }`,
      goldLight +
        `
    varying float power;
    void main(){
      vec2 q=gl_PointCoord-.5;
      gl_FragColor=vec4(sodium*power*1.35*exp(-dot(q,q)*22.),1.);
    }`,
      uniforms,
      true,
    ),
  );
  const glass = new T.Mesh(jets, material(glassVertex, glassFragment, uniforms, false));
  const raysVisible = new T.Mesh(strands, material(lineVertex, lineFragment, uniforms, true));
  // Drops thrown off by the flared receiving mouths. Their start times
  // follow the leading edge of each water jet, ahead of the optical gate.
  const spray = new T.BufferGeometry();
  const drops: number[] = [],
    timing: number[] = [];
  arches.forEach(({ z }, i) => {
    for (let j = 0; j < 620; j++) {
      drops.push(Math.random(), Math.random(), Math.random());
      timing.push(i, z);
    }
  });
  spray.setAttribute('position', new T.Float32BufferAttribute(drops, 3));
  spray.setAttribute('timing', new T.Float32BufferAttribute(timing, 2));
  const splashes = new T.Points(
    spray,
    material(
      goldLight +
        `
    attribute vec2 timing;
    uniform float pixelHeight;
    varying float power,alpha;
    void main(){
      float velocity=.45+1.64*position.z;
      float life=(velocity+sqrt(velocity*velocity+10.2))/9.81;
      float t=mod(pipes+position.y,life);
      float a=position.x*6.283185;
      float r=.07+t*(.61+position.z*.46);
      vec3 p=vec3(3.45+r*cos(a),.52+velocity*t-4.905*t*t,timing.y+r*sin(a));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      gl_PointSize=clamp(pixelHeight*.009/max(.05,gl_Position.w),1.6,6.);
      vec4 jet=jetState[int(timing.x+.5)];
      power=jet.w;
      alpha=float(hasWater(jet,jet.y+t))*(.26+.58*position.z)*min(1.,gl_PointSize*.32);
    }`,
      goldLight +
        `
    varying float power,alpha;
    void main(){
      float d=max(0.,1.-length(gl_PointCoord-.5)*2.);
      gl_FragColor=vec4((vec3(.15,.26,.30)+sodium*power*.52)*d*d*alpha,1.);
    }`,
      uniforms,
      true,
    ),
  );
  splashes.frustumCulled = false;
  splashes.renderOrder = 9;
  // The cut sheds a short train of beads on each fresh end. Give them
  // a small distribution of exit velocities and follow free fall until
  // they enter the trough.
  const beads = new T.BufferGeometry();
  const endsAtCut: number[] = [],
    axes: number[] = [];
  arches.forEach(({ rise, z }, i) => {
    const { section } = stream(rise);
    const launch = section(0);
    for (let j = 0; j < 390; j++) {
      const side = j % 2;
      const rho = Math.sqrt(Math.random()) * nozzleRadius;
      const a = Math.random() * 2 * Math.PI;
      endsAtCut.push(rho * Math.cos(a), rho * Math.sin(a), Math.random() + side);
      axes.push(i, z, launch.speed * launch.tangent.x, launch.speed * launch.tangent.y);
    }
  });
  beads.setAttribute('position', new T.Float32BufferAttribute(endsAtCut, 3));
  beads.setAttribute('axis', new T.Float32BufferAttribute(axes, 4));
  const flecksAtCut = new T.Points(
    beads,
    material(
      goldLight +
        `
    attribute vec4 axis;
    uniform float pixelHeight;
    varying float alpha;
    void main(){
      vec4 jet=jetState[int(axis.x+.5)];
      float first=pipes-jet.x;
      float release=.12*(fract(position.z)-.5);
      float age=jet.z-release-floor(position.z)*gapLength;
      if(first<jet.y+.4)age=first-release;
      if(age<=.0||age>jet.y+.12){
        gl_Position=vec4(0.,0.,2.,1.);return;
      }
      float speed=length(axis.zw);
      vec3 spread=vec3(-axis.w*position.x/speed,axis.z*position.x/speed,position.y);
      vec3 start=vec3(-${span / 2},${launchHeight},axis.y);
      vec3 velocity=vec3(axis.zw,0.)*(1.+.013*sin(position.z*75.));
      vec3 q=start+spread*(1.+age*(.66+fract(position.z)*2.7))+age*velocity;
      q.y-=4.905*age*age;
      gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      gl_PointSize=clamp(pixelHeight*(.009+.017*fract(position.z))/max(.01,gl_Position.w),1.25,8.);
      alpha=step(0.,q.y)*min(1.,gl_PointSize*.35);
    }`,
      goldLight +
        `
    varying float alpha;
    void main(){
      float r=2.*length(gl_PointCoord-.5);
      gl_FragColor=vec4(vec3(.14,.28,.33)*alpha*max(0.,1.-r),1.);
    }`,
      uniforms,
      true,
    ),
  );
  flecksAtCut.frustumCulled = false;
  flecksAtCut.renderOrder = 10;
  const group = new T.Group();
  group.add(flecksAtCut, splashes);
  group.add(glass, raysVisible, flecks);
  glass.renderOrder = 6;
  raysVisible.renderOrder = 7;
  flecks.renderOrder = 8;
  return group;
}
