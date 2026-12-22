import { foldLight, dropletLight } from './fold.ts';
import * as T from 'three';
import { lens, sheet, head, speed, gravity, throwDistance, scanExtent, farScale, flight } from './scan.ts';

const constant = (x: number) => x.toFixed(7);
const vector = (p: T.Vector3) => 'vec3(' + p.toArray().map(constant).join(',') + ')';

export const rainOptics = `
uniform float seconds, beam, flow, power;
uniform sampler2D grain, trace;
const vec3 lens=${vector(lens)};
const vec3 screenCentre=${vector(sheet)};
const float dropHeight=${constant(head)};
const float g=${constant(gravity)};
const float initialSpeed=${constant(speed)};
const float range=${constant(throwDistance)};
const float farRatio=${constant(farScale)};
const vec3 laser=vec3(.035,.72,1.);
float hash(vec2 p){return texture2D(grain,p/512.).r;}
float flight(float y){
  return (sqrt(initialSpeed*initialSpeed+2.*g*max(dropHeight-y,0.))-initialSpeed)/g;
}
vec2 projected(vec3 p){
  float t=range/max(.001,lens.z-p.z);
  return (p.xy-lens.xy)*t+lens.xy-screenCentre.xy;
}
float laserLine(vec2 q){
  vec2 tex=.5+q/${constant(2 * scanExtent)};
  return texture2D(trace,tex).r*beam;
}
float scanning(vec3 p){
  float ratio=(lens.z-p.z)/range;
  return laserLine(projected(p))/max(.15,ratio);
}
// A travelling envelope at the header modulates the number of drops.
// The time of release is the same at every point on a ballistic trajectory.
float flux(float x,float birth){
  float gap=smoothstep(.72,.99,cos(.73*birth)*cos(1.37*birth+.5));
  float slant=x+.25*sin(x*.93+1.3*birth);
  float veil=smoothstep(-.4,.74,cos(1.73*slant+1.54*birth)+.28*sin(5.*slant-birth));
  return smoothstep(.0,1.3,birth)*(1.-gap*.88*veil)*(.84+.16*veil);
}
float sheetOffset(float x,float age,float birth){
  return age*(.072*sin(4.85*x+3.1*birth)+.042*sin(10.2*x-5.3*birth)+.12*sin(.74*x+1.45*birth));
}
float drift(float x,float age,float birth){
  float spread=.17*sign(x)*smoothstep(3.,5.4,abs(x));
  return age*(.082*sin(2.4*x+2.7*birth)+.108*cos(2.18*birth+.8*x)+spread);
}
float thickness(vec2 at){
  float age=flight(at.y),birth=flow-age;
  float jet=hash(vec2(at.x*10.,birth*4.));
  float broken=hash(vec2(at.x*73.,birth*21.));
  float rim=1.-smoothstep(5.15,5.66,abs(at.x-drift(at.x,age,birth)));
  return rim*flux(at.x,birth)*(.62+.52*jet+.43*broken)*(3.85/(1.6+age*g));
}
float passed(vec2 q){
  vec3 ray=screenCentre+vec3(q,0.)-lens;
  return exp(-3.5*thickness(q+screenCentre.xy)*length(ray)/range);
}
// Green stores the part of the trace intercepted by the falling water.
// The final mip level is an area integral, the others give the nearby
// droplets a progressively softer return from the same moving drawing.
float intercepted(){
  return min(1.35,beam*70.*textureLod(trace,vec2(.5),10.).g);
}
float localSpill(vec2 p){
  vec2 uv=.5+(p-screenCentre.xy)/${constant(2 * scanExtent)};
  float edge=smoothstep(.0,.13,min(.5-abs(uv.x-.5),.5-abs(uv.y-.5)));
  return edge*beam*(textureLod(trace,uv,5.3).g*.69+textureLod(trace,uv,7.).g*.51);
}
float forward(float cosine,float asymmetry){
  float a=asymmetry;
  return (1.-a*a)/pow(1.+a*a-2.*a*cosine,1.5);
}
`;

const volumeVertex =
  rainOptics +
  `
attribute vec2 tangent2;
varying vec3 world, normalToFan;
void main(){
  vec3 direction = screenCentre+vec3(position.xy,0.)-lens;
  world=lens+direction*mix(.006,farRatio,position.z);
  normalToFan=normalize(cross(direction,vec3(tangent2,0.)));
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const volumeFragment =
  rainOptics +
  `
varying vec3 world, normalToFan;
void main(){
  vec3 toEye=normalize(cameraPosition-world);
  vec3 ray=world-lens;
  float along=length(ray);
  float phase=forward(dot(toEye,ray/along),.49);
  float trans=world.z<screenCentre.z?passed(projected(world)):1.;
  // The scattered ray can cross the screen a second time on the way
  // to the eye. Use the same optical depth in both directions.
  if((world.z-screenCentre.z)*(cameraPosition.z-screenCentre.z)<0.){
    vec3 pane=world+toEye*((screenCentre.z-world.z)/toEye.z);
    if(pane.y>0.&&pane.y<dropHeight)
      trans*=exp(-3.5*thickness(pane.xy)/max(.08,abs(toEye.z)));
  }
  float fog=.31+.76*hash(world.xz*.58+world.y*.34+vec2(.02,-.038)*seconds)
                +.53*hash(world.yz*1.1-.083*seconds);
  fog*=.39+.29*exp(-abs(world.z+41.)*.36);
  fog*=.76+.53*hash(world.yz*.62+.37*world.x+vec2(.08,-.13)*seconds);
  float distanceToEye=length(cameraPosition-world);
  // A thin swept surface has a long optical path near tangency. Give
  // the source a finite waist and the sheet a finite thickness.
  float cosine=abs(dot(toEye,normalize(normalToFan)));
  float chord=inversesqrt(cosine*cosine+.0017);
  float intensity=beam*chord*trans*fog*exp(-.034*(along+distanceToEye))*
    (.63+.37*phase)*.34/(along+.30);
  gl_FragColor=vec4(laser*intensity,1.);
}`;

const sheetVertex =
  rainOptics +
  `
varying vec3 world;
void main(){
  world=position;
  float age=flight(world.y);
  world.z+=sheetOffset(world.x,age,flow-age);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const sheetFragment =
  rainOptics +
  foldLight +
  dropletLight +
  `
varying vec3 world;
void main(){
  vec3 eyeRay=cameraPosition-world;
  vec3 v=normalize(eyeRay);
  float age=flight(world.y),birth=flow-age;
  float d=thickness(world.xy);
  float opacity=1.-exp(-3.5*d/max(.08,abs(v.z)));
  float line=scanning(world);
  vec2 jet=vec2(134.*(world.x-drift(world.x,age,birth)),23.*birth);
  float strand=hash(jet+vec2(.0,age));
  float wisps=hash(vec2(32.*world.x,3.*birth));
  float fine=hash(vec2(234.*world.x,150.*birth));
  float density=.36+.74*strand+.37*wisps+.35*fine;
  float cosine=dot(normalize(world-lens),v);
  float scattering=.61+.34*forward(cosine,.58);
  float captured=intercepted();
  vec3 water=(vec3(.002,.0017,.0013)+vec3(.18,.50,.63)*.025*captured)*density;
  water+=laser*(3.25*line+.009*captured+localSpill(world.xy))*scattering*density;
  if(lift>2.){
    vec2 nearest=vec2(clamp(world.x,-4.65,-.84),3.55);
    float d2=dot(world.xy-nearest,world.xy-nearest);
    water+=daylightColour*density*smoothstep(2.42,4.62,lift)*(.004+.024/(1.+d2*.156));
  }
  if(lift>2.&&abs(world.y-turn.y)<1.56){
    float white=linkLight(world);
    if(white>.001){
      float escape=escapeFactor(3.5*d,v.z);
      float incidence=dot(sunlightIntoRain,v);
      vec3 scattering=bow(v)+vec3(.018+.005*forward(incidence,.66));
      water+=scattering*white*escape*density*8.6;
    }
  }
  water*=exp(-.019*length(eyeRay));
  gl_FragColor=vec4(water,opacity);
}`;

const sprayVertex =
  rainOptics +
  `
uniform float pixelHeight;
varying float bright,age;
varying vec3 world;
void main(){
  float period=${constant(flight(0))};
  age=mod(position.y+flow,period);
  float birth=flow-age;
  float x=position.x;
  world=vec3(x+drift(x,age,birth)+(position.z-.5)*age*.34,dropHeight-age*(initialSpeed+.5*g*age),
    screenCentre.z+sheetOffset(x,age,birth)+(position.z-.5)*(.08+.48*age));
  vec4 view=viewMatrix*vec4(world,1.);
  gl_Position=projectionMatrix*view;
  float diameter=pixelHeight*(.007+.008*position.z)/max(.1,-view.z);
  gl_PointSize=clamp(1.4+diameter,1.5,8.);
  bright=flux(x,birth)*min(1.,diameter)*smoothstep(.0,.13,age);
}`;
const sprayFragment =
  rainOptics +
  foldLight +
  `
varying float bright,age;
varying vec3 world;
void main(){
  float radius=2.*length(gl_PointCoord-.5);
  float strength=bright*pow(max(0.,1.-radius),1.7);
  float line=scanning(world);
  gl_FragColor=vec4((vec3(.0009,.0007,.00045)+daylightColour*(linkLight(world)*.144+smoothstep(2.42,4.62,lift)*.009)+laser*(.043*intercepted()+line*12.))*strength,1.);
}`;

// A cloud of short-lived droplets leaves the pool with an upward velocity.
const splashVertex =
  rainOptics +
  `
uniform float pixelHeight;
varying float splash;
void main(){
  float life=.21+.38*position.z;
  float t=mod(flow+position.y,life);
  float angle=position.y*163.82;
  vec3 p=vec3(position.x+.77*t*cos(angle),.5*g*t*(life-t),screenCentre.z+1.22*t*sin(angle));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  splash=flux(position.x,flow-${constant(flight(0))}-t)*(.3+.7*position.z);
  gl_PointSize=clamp(pixelHeight*.017/max(.1,gl_Position.w),1.6,7.);
}`;
const splashFragment =
  rainOptics +
  foldLight +
  `
varying float splash;
void main(){
  float radius=2.*length(gl_PointCoord-.5);
  gl_FragColor=vec4((vec3(.0019,.0015,.0009)+daylightColour*smoothstep(2.42,4.62,lift)*.041+vec3(.20,.64,.76)*intercepted()*.053)*splash*max(0.,1.-radius),1.);
}`;

export function waterCurtain(geometry: T.BufferGeometry, uniforms: Record<string, T.IUniform>) {
  function material(vertexShader: string, fragmentShader: string, additive = true) {
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      depthWrite: false,
      side: T.DoubleSide,
    });
    material.forceSinglePass = true;
    return material;
  }
  const curtain = new T.Group();
  function add(mesh: T.Mesh | T.Points, order: number) {
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    curtain.add(mesh);
  }
  const net = new T.PlaneGeometry(12.66, head, 190, 165).translate(0, head / 2, sheet.z);
  add(new T.Mesh(net, material(sheetVertex, sheetFragment, false)), 2);
  add(new T.Mesh(geometry, material(volumeVertex, volumeFragment)), 3);
  function seeds(count: number) {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = (Math.random() - 0.5) * 11.04;
      positions[i + 1] = Math.random() * flight(0);
      positions[i + 2] = Math.random();
    }
    const drops = new T.BufferGeometry();
    drops.setAttribute('position', new T.BufferAttribute(positions, 3));
    return drops;
  }
  add(new T.Points(seeds(65000), material(sprayVertex, sprayFragment)), 4);
  add(new T.Points(seeds(7500), material(splashVertex, splashFragment)), 5);
  return curtain;
}
