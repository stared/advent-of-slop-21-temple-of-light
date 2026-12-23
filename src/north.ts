import { collector, collectorLight } from './collector.ts';
import { impacts, impactField, trayDepth } from './impact.ts';
import { waterOptics, waterImage } from './basin.ts';
import { detector, elevation } from './pairs.ts';
import { foldLight } from './fold.ts';
import { finishes } from './finishes.ts';
import * as T from 'three';
import { vertexWithWater, vertexShader, entranceAir } from './light.ts';
import { waterCurtain, rainOptics } from './rain.ts';
import { coincidences } from './coincidences.ts';
import { schedule, sinceCut, transmitted } from './jet.ts';
import { guides, goldLight } from './guides.ts';
import { scanner, rainSequence } from './scan.ts';
import { thresholds, crosses } from './route.ts';
import { vaults } from './vault.ts';

const surfaceShader =
  rainOptics +
  goldLight +
  `
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
uniform mat4 projectionMatrix;
uniform sampler2D reflectedFloor, sensorImage;
uniform int pass;
uniform vec4 bendPlane;
uniform vec3 eye;
uniform float alignment,charge,pump,gateWidth,jetFlux;

float square(float x){return x*x;}
vec3 bounce(vec3 at, vec3 normal, vec3 view, float r, float gloss){
  vec3 direction=at-p;
  float falloff=square(r)/(square(r)+dot(direction,direction));
  vec3 l=normalize(direction);
  float diffuse=max(0.,dot(l,normal));
  float spec=pow(max(0.,dot(normal,normalize(view+l))),gloss);
  return vec3(falloff*clearPath(length(direction))*(diffuse+.6*spec*step(.0001,diffuse)));
}
${finishes}
${foldLight}
vec2 tileUV(vec3 normal){
  if(abs(normal.z)>.77)return p.xy;
  if(abs(normal.y)>.94 && p.y<1.)return p.xz;
  if(p.y>5.2&&p.z>=-49.1&&p.z<=-26.&&length(vec2(p.x,p.y-5.28))>11.8)
    return vec2(p.z,12.5*atan(p.x,p.y-5.28));
  if(abs(normal.y)>.76)return p.xz;
  return p.zy;
}
float joint(vec2 q){
  vec2 h=min(fract(q),1.-fract(q));
  vec2 grout=1.-smoothstep(vec2(.001),.003+fwidth(q),h);
  return max(grout.x,grout.y);
}
${waterOptics}
${collectorLight}
${impactField}
${waterImage}

// Follow the view through the actual moving interface into the shallow
// recirculating trays. The west channel is shielded by the inlet pipes.
vec3 poolView(vec3 v,vec2 screen,vec3 illumination,float caught,float share){
  bool rain=p.z>-50.;
  vec4 field=disturbance(p.xz);
  vec3 normal=normalize(vec3(field.x,1.,field.z));
  vec3 ray=reflect(-v,normal);
  vec3 centre=rain?vec3(0.,0.,-37.5):vec3(0.,0.,-57.);
  vec3 extent=rain?vec3(12.5,17.78,11.5):vec3(12.,10.,7.);
  vec3 image=waterImage(p,ray,screen,centre,extent);
  vec3 inside=refract(-v,normal,etaWater);
  vec2 relative=p.xz-(rain?vec2(0.,-36.5):vec2(sign(p.x)*4.1,-57.));
  vec2 bank=bankDistances(relative,rain?vec2(6.495,5.695):vec2(1.57,3.72),inside.xz);
  float toBed=-(${trayDepth}+p.y)/inside.y;
  float path=min(toBed,min(bank.x,bank.y));
  vec3 hit=p+inside*path;
  vec2 tile=path>=toBed?hit.xz:(bank.x<bank.y?hit.zy:hit.xy);
  vec3 stone=limestone(tile,vec2(.65,.48),.25,1.).colour;
  vec3 trans=exp(-absorption*path);
  vec3 bed=stone*surface.rgb*illumination*etaWater*etaWater*trans*trans;
  if(!rain&&jetFlux>0.&&path>=toBed)
    bed+=stone*surface.rgb*trayReturn(hit.xz)*etaWater*etaWater*trans;
  float reflected=waterReflectance(abs(dot(normal,v)));
  vec3 result=mix(bed,image,reflected);
  // Only actual recent collisions whiten the surface.
  float froth=1.-exp(-field.a*6.);
  vec3 diffuse=illumination*.27;
  if(rain)diffuse+=laser*caught*.045+daylightColour*.021*share;
  return mix(result,diffuse,froth);
}
void main(){
  int kind=int(surface.w+.5);
  if(kind==11)kind=1;
  vec3 nn=normalize(n)*(gl_FrontFacing?1.:-1.);
  vec3 v=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==6)ro=mix(ro,p,clamp(-dot(bendPlane,vec4(ro,1.))/dot(p-ro,bendPlane.xyz),0.,1.));
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  float dist=length(ro-p);
  bool floorSurface=kind==2||kind==3;
  float metal=kind==1?1.:0.;
  vec2 st=tileUV(nn);
  vec3 base=surface.rgb;
  Finish finish=Finish(vec3(1.),0.,.6,0.);
  if(kind==0||kind==2){
    vec2 grid=floorSurface?vec2(1.6,1.2):vec2(2.52,1.32);
    finish=limestone(st,grid,floorSurface?.82:.05,1.);
    // The stone beneath the vaults is dark when damp.
    float soaking=smoothstep(.35,.76,hash(st*vec2(.73,1.1))+.12*hash(st*7.8));
    float low=1.-smoothstep(.15,1.3,p.y);
    float wet=soaking*max(low,float(floorSurface))*(1.-smoothstep(62.,70.,-p.z));
    base*=.86-.43*wet;
    finish.roughness*=1.-.41*wet;
  }else if(kind==1)finish=bronze(st);
  base*=finish.colour;
  nn=relief(p,nn,finish.height);
  float occ=floorSurface?.82+.18*smoothstep(.03,.54,length(eye.xz-p.xz)):.36+.64*smoothstep(0.,1.3,p.y);

  vec3 light=vec3(.014,.028,.041)*(.71+.25*nn.y);
  float shine=mix(18.,78.,metal)*(1.26-.6*finish.roughness);

  // The return along the stone throat is the only warm light in the vault.
  light+=vec3(.46,.29,.135)*bounce(vec3(0.,2.55,-18.45),nn,v,2.2,shine)*
     (alignment*gateWidth/2.24)*(1.-smoothstep(25.,40.,-p.z));
  light+=vec3(.32,.23,.14)*alignment*(gateWidth/2.24)*bounce(vec3(0.,2.2,-26.2),nn,v,2.4,shine)*(1.-smoothstep(28.,38.,-p.z));
  float vault=1.-smoothstep(48.95,53.,-p.z);
  float caught=intercepted();

  vec3 wash=vec3(.12,.67,.91);

  // A 4 by 4 reduction of the scanned drawing. Red is incident
  // energy and green the fraction scattered by the curtain. What is
  // left travels to the black absorber, at a different magnification.
  if(beam>0. && vault>0.){
    vec3 scatter=vec3(0.);
    for(int i=0;i<16;i++){
      vec2 uv=(vec2(i%4,i/4)+.5)/4.;
      vec2 weight=texelFetch(trace,ivec2(i%4,i/4),8).rg;
      vec3 patchAt=screenCentre+vec3((uv-.5)*8.4,0.);
      vec3 absorberAt=lens+(patchAt-lens)*farRatio;
      scatter+=weight.g*bounce(patchAt,nn,v,4.7,shine)*clearPath(length(patchAt-lens));
      scatter+=.16*max(0.,weight.r-weight.g)*bounce(absorberAt,nn,v,4.,shine)*clearPath(length(absorberAt-lens));
    }
    light+=wash*vault*(beam*(70./16.)*scatter+.14*power*bounce(lens,nn,v,1.6,shine));
  }
  if(p.z> -26.1&&abs(p.x)<2.28)light*=.58+.42*smoothstep(.0,.44,2.35-abs(p.x));
  if(p.z< -26.&&p.z> -49.){
    float bevel=abs(fract((-p.z-26.14)/3.78+.5)-.5)*3.78;
    float radial=length(vec2(p.x,max(0.,p.y-5.28)));
    occ*=1.-.48*smoothstep(12.,12.48,radial)*(1.-smoothstep(.2,.72,bevel));
    if(floorSurface)occ*=.23+.77*smoothstep(.12,1.14,12.43-abs(p.x));
  }
  if(p.z < -45.){
    float through=smoothstep(45.,50.,-p.z);
    vec3 fill=vec3(0.);
    for(int i=0;i<9;i++){
      float phase=float(i)*.392699;
      float apex=4.09+2.42*sin(phase);
      float z=-53.9-float(i)*.775;
      float x=clamp(p.x,-3.45,3.45);
      float y=.51+(apex-.51)*(1.-square(x/3.45));
      float intensity=jetState[i].w;
      fill+=bounce(vec3(x,y,z),nn,v,1.55,shine)*intensity*.36;
      if(kind!=3||p.x<0.)fill+=bounce(vec3(sign(p.x)*3.45,.64,z),nn,v,.54,shine)*intensity*.26;
    }
    if(jetFlux>0.)light+=wallReturn(p);
    float ambient=smoothstep(45.,49.,-p.z)*(1.-smoothstep(52.,60.,-p.z));
    light+=sodium*(fill*through*(1.-smoothstep(64.,69.,-p.z)));
    light+=vec3(.11,.42,.55)*ambient*power*.098;
    for(int s=-1;s<=1;s+=2){
      light+=vec3(.12,.49,.59)*power*.23*through*bounce(vec3(float(s)*8.8,2.4,-50.),nn,v,2.5,shine);
    }
  }
  if(p.z < -62.){
    float arch=1.-smoothstep(66.,76.,-p.z);
    light+=sodium*.32*arch*jetFlux*bounce(vec3(0.,2.8,-63.),nn,v,2.4,shine);
    light+=vec3(.4,.46,.74)*charge*.66*bounce(vec3(0.,3.12,-69.27),nn,v,1.08,shine);
    light+=vec3(.30,.12,.65)*pump*bounce(vec3(0.,3.04,-68.49),nn,v,1.33,shine);
    light+=vec3(.61,.68,1.)*charge*(.48*bounce(vec3(0.,7.47,-85.36),nn,v,4.2,shine)
                +.41*bounce(vec3(0.,2.88,-85.46),nn,v,3.8,shine));
    if(p.z< -67.2)occ*=.23+.77*smoothstep(.03,1.14,10.98-abs(p.x));
    if(floorSurface)occ*=.42+.58*smoothstep(.0,1.25,86.54+p.z);
  }
  float share=footprint.w;
  if(p.z>-50.&&p.z< -25.){
    light+=daylightColour*share*(.69*bounce(vec3(11.9,3.54,-46.94),nn,v,3.1,shine)
          +1.35*bounce(footprint.xyz,nn,v,4.1,shine));
    light+=daylightColour*.085*bounce(vec3(12.6,2.,-46.94),nn,v,1.92,shine)*smoothstep(.2,2.,lift);
  }
  light*=occ;
  vec3 color=base*light;
  if(share>0.&&p.x< -10.&&p.z> -47.&&p.z< -30.){
    color+=base*daylightColour*linkLight(p)*acrossRain(p)*max(0.,dot(-sunlightIntoRain,nn));
  }
  if(kind==1)color+=light*base*(.06+.26*pow(1.-abs(dot(v,nn)),3.));
  if(kind==4){
    vec2 uv=projected(p);
    float ribs=.42+.58*smoothstep(.0,.19,fract(p.y*8.6));
    color=base*light*.4+laser*(.62*scanning(p)*passed(uv))*clearPath(length(p-lens))*ribs;
  }
  if(kind==8){
    float tile=joint(st/.288);
    color=(vec3(.003,.004,.006)+charge*vec3(.003,.004,.008))*(1.-tile*.79)*(.84+.23*hash(st*65.));
  }
  if(kind==10){
    vec3 axial=vec3(0.,${Math.sin(elevation)},-${Math.cos(elevation)});
    vec3 vertical=vec3(0.,-axial.z,axial.y);
    vec3 center=vec3(0.,${detector.height},${detector.z});
    vec3 r=reflect(-v,nn);
    vec3 toScreen=center-p;
    float t=dot(toScreen,axial)/max(.001,dot(r,axial));
    vec3 q=r*t-toScreen;
    vec2 uv=vec2(q.x,dot(q,vertical))/(2.*${detector.radius})+.5;
    vec3 echo=texture2D(sensorImage,uv).rgb;
    float region=1.-smoothstep(.497,.503,length(uv-.5));
    float edge=pow(1.-abs(dot(v,nn)),4.);
    color+=region*(echo*clearPath(t)*.81+vec3(.006,.009,.017)*charge);
    color+=vec3(.007,.009,.013)*(.15+edge+charge);
  }
  if(kind==9){
    // Visible scatter from the violet pump housing. The relay passes IR.
    color+=vec3(.39,.115,1.)*pump*(.34+2.6*exp(-dot(p.xy-vec2(0.,3.04),p.xy-vec2(0.,3.04))*102.));
  }
  if(kind==5){
    float r=length(p-lens);
    color+=laser*beam*(.18+13.*exp(-r*r*104.));
  }
  if(floorSurface){
    vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
    vec2 screen=.5+.5*clip.xy/clip.w;
    screen.x=1.-screen.x;
    if(kind==3){
      color=poolView(v,screen,light,caught,share);
    }else{
      vec3 reflection=textureLod(reflectedFloor,screen+nn.xz*.19,finish.roughness*5.2).rgb;
      float wet=.25+.75*smoothstep(.16,.68,hash(st*vec2(.7,1.25)));
      color=mix(color,reflection,wet*(.043+.41*pow(1.-abs(v.y),5.))*(1.-.78*finish.grout));
    }
  }

  vec2 layer=sprayDepth(ro,p);
  vec3 air=vec3(.009,.020,.030)*(.19+vault*power);
  air+=vec3(.025,.034,.064)*charge*smoothstep(65.,77.,-p.z);
  color=mix(air,color,clearPath(dist));
  vec3 glow=wash*.092*caught+daylightColour*.093*share;
  color=mix(glow,color,exp(-layer.x));
  color=mix(sodium*.085*jetFlux,color,exp(-layer.y));
  if(lift>.001)color+=sharedAir(ro,-v,dist);
  gl_FragColor=vec4(color,1.);
}`;

export function north(uniforms: Record<string, T.IUniform>, person: T.Group) {
  const flow = { value: 0 };
  const water = impacts();
  uniforms = {
    ...uniforms,
    rainMist: { value: water.rainCloud.texture },
    jetMist: { value: water.jetCloud.texture },
    rainMix: water.rainCloud.blend,
    jetMix: water.jetCloud.blend,
  };
  const laser = scanner(rainOptics, { ...uniforms, flow });
  const local = {
    rainSurface: { value: water.basin.texture },
    jetSurface: { value: water.trough.texture },
    jetState: { value: schedule.map(({ delay, duration }) => new T.Vector4(delay, duration, 0, 0)) },
    charge: { value: 0 },
    pump: { value: 0 },
    ...uniforms,
    pipes: { value: -1 },
    flow,
    beam: { value: 0 },
    power: { value: 0 },
    trace: { value: laser.texture },
    jetFlux: { value: 0 },
    gateWidth: { value: 0 },
    sensorImage: { value: null as T.Texture | null },
  };
  const returns = collector(local);
  const shader = new T.ShaderMaterial({
    vertexShader: vertexWithWater(impactField + 'vec3 elevation(vec2 at){return disturbance(at).xyz;}', 3),
    fragmentShader: surfaceShader,
    uniforms: { ...local, returnedLight: { value: returns.texture } },
    side: T.DoubleSide,
  });
  const { rain, gallery, observatory, floor } = vaults(shader);
  const group = new T.Group();
  const pane = new T.Mesh(
    new T.PlaneGeometry(4.41, 4.01),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: entranceAir,
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.SrcAlphaFactor,
    }),
  );
  pane.position.set(0, 2, -18.98);
  pane.renderOrder = 10;
  group.add(pane);
  const curtain = waterCurtain(laser.geometry, local, water.rain);
  const streams = guides(local, water.spray);
  const pairs = coincidences(local, person);
  group.add(rain, gallery, observatory, floor, curtain, streams, pairs.image);
  const runRain = rainSequence();
  let time = 0;
  let observation = -1;
  function prime(renderer: T.WebGLRenderer, samples: number) {
    // See both the mouth of the passage and the curtain from here.
    // Warms the alpha blends, depth formats and sample counts used for
    // the reflected and direct views. Drawing beyond the door misses
    // its air layer. A single-sample pass misses the MSAA pipelines.
    const before = renderer.getRenderTarget();
    const camera = new T.PerspectiveCamera(71, 1, 0.12, 80);
    camera.position.set(0, 1.62, -15);
    laser.paint(renderer, 0);
    returns.draw(renderer);
    for (const count of samples ? [0, samples] : [0]) {
      const target = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: count });
      if (count === samples) target.depthTexture = new T.DepthTexture(8, 8);
      renderer.setRenderTarget(target);
      renderer.render(group, camera);
      renderer.setRenderTarget(before);
      target.dispose();
    }
  }
  function restartScan() {
    time = runRain(0, false, true, true).time;
  }
  function advance(dt: number, northGap: number) {
    const visitor = person.position;
    const z = visitor.z;
    if (observation < 0 && crosses(visitor.x, z, thresholds.counter)) observation = 0;
    if (observation >= 0) {
      observation += dt;
      local.pump.value = T.MathUtils.smoothstep(observation, 0.0, 1);
      if (observation > 1) local.charge.value = pairs.count(dt);
    }
    if (local.pipes.value < 0 && crosses(Math.abs(visitor.x), z, thresholds.jets)) local.pipes.value = 0;
    if (local.pipes.value >= 0) local.pipes.value += dt;
    local.gateWidth.value = northGap;
    const inside = northGap > 0.32 && z <= -19 && z >= -26 && Math.abs(visitor.x) < 2.1;
    const state = runRain(dt, inside, crosses(visitor.x, z, thresholds.projector));
    flow.value = state.flow;
    time = state.time;
    water.advance(flow.value, local.pipes.value);
    const clock = local.pipes.value;
    local.jetFlux.value = 0;
    local.jetState.value.forEach((jet, i) => {
      jet.z = sinceCut(clock, i);
      jet.w = transmitted(clock, i);
      local.jetFlux.value += jet.w / schedule.length;
    });
  }
  function prepare(renderer: T.WebGLRenderer, z: number, transmission = 1) {
    group.visible = true;
    water.publish(flow.value, local.pipes.value);
    if (local.jetFlux.value > 0) returns.draw(renderer);
    // The rear face of the rain vault is also the south wall of the
    // gallery. Keep it when looking back along the central aisle.
    gallery.visible = z < -19;
    observatory.visible = gallery.visible;
    pairs.image.visible = observatory.visible && observation > 1;
    if (pairs.image.visible && z < -67) {
      pairs.capture(renderer);
      local.sensorImage.value = pairs.screen;
    }
    streams.visible = gallery.visible && local.pipes.value > 0;
    curtain.visible = flow.value > 0;
    local.beam.value = local.power.value = 0;
    if (time > 0 && transmission > 0) {
      const { peak, power } = laser.paint(renderer, time);
      local.beam.value = peak * transmission;
      local.power.value = power * transmission;
    }
  }
  return {
    group,
    shader,
    floor,
    jetFlux: local.jetFlux,
    prime,
    restartScan,
    advance,
    prepare,
    flow: local.flow,
    pipes: local.pipes,
  };
}
