import { theatre } from './lanterns.ts';
import { glass } from './polariscope.ts';
import { waves, skin } from './basin.ts';
import { finishes } from './finishes.ts';
import { instrument } from './heliograph.ts';
export function vertexWithWater(water = '') {
  return `
${water ? 'uniform float seconds;' + water : ''}
attribute vec4 finish;
// At grazing angles a wave triangle may cover only one MSAA sample.
// Interpolating at the pixel centre can put the ray outside the pool.
centroid varying vec3 p;
varying vec3 n, materialPoint;
varying vec4 surface;
void main(){
  surface=finish;
  materialPoint=position;
  n=mat3(modelMatrix)*normal;
  vec4 world=modelMatrix*vec4(position,1.);
  ${water ? 'if(finish.w==12.)world.y=elevation(world.xz).y;' : ''}
  p=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
}
export const vertexShader = vertexWithWater();
export const hallVertex = vertexWithWater(waves);
export const optics = `
centroid varying vec3 p;
varying vec3 n,materialPoint;
varying vec4 surface;
uniform mat4 projectionMatrix;
uniform sampler2D grain, reflectedFloor, reflectedWall;

uniform float opening, alignment, gate;
uniform vec2 bays;
uniform int pass;
uniform vec3 eye;
const vec2 slope=vec2(.62,0.);
const vec3 sun=vec3(1.,.695,.366);
const vec3 sky=vec3(.18,.63,1.);

float noise(vec2 q){return texture2D(grain,q/512.).r-.5;}
const vec2 focus=vec2(0.,-7.5);
const vec2 slitFoot=vec2(-.84,21.32);
const vec2 slitRadius=vec2(.72,.15);
uniform highp sampler2DShadow solarDepth;
uniform vec2 slopes[32];
uniform highp sampler3D cloud;
uniform float cloudBlend;
uniform float seconds;

float aperture(vec2 q,float blur){
  if(opening==0.)return 0.;
  float r=length(q-vec2(2.07*(1.-alignment),0.));
  return 1.-smoothstep(-blur,blur,r-opening*mix(.81,2.77,alignment));
}
float slit(vec3 x){
  vec2 a=abs(x.xz-x.y*slope-slitFoot)-slitRadius;
  float b=.001+.006*max(0.,3.6-x.y);
  return 1.-smoothstep(-b,b,max(a.x,a.y));
}
// Query the same angular sample on the inward and reflected legs.
float visible(vec3 x,int i,float s){
  vec2 uv=(x.xz-eye.xz-s*(x.y-.9)*slopes[i])/vec2(3.12,1.64)+.5;
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return 1.;
  vec2 tile=vec2(i%8,i/8)+(s<0.?vec2(0.,4.):vec2(0.));
  return texture(solarDepth,vec3((uv+tile)/8.,.5-.46*s*(x.y-.9)-.00166));
}
${instrument}
float mirror(vec2 q){
  float angle=atan(q.y,q.x);
  float joint=length(q)*abs(cos(3.*angle))*.333333;
  return step(length(q),1.2)*step(.006,joint)*.84;
}
// Integrate the visible fraction of the Sun. Follow each sample back to
// the correct aperture, unfolding its path across the horizontal mirror.
float irradiance(vec3 x,vec3 normal,float s){
  bool passage=x.z>19.;
  if(!passage&&eclipse.x>.999){
    float ray=projection(x,s,1.);
    vec3 incoming=normalize(vec3(pupil.x-x.x,s*pupil.y-x.y,pupil.z-x.z));
    float result=ray*max(0.,dot(incoming,normal));
    if(s>0.) result+=perforations(x,.005)*max(0.,dot(toSun,normal));
    return result;
  }
  if(passage&&s<0.)return 0.;
  vec2 center=passage?slitFoot:focus;
  vec2 q=x.xz-center-s*x.y*slope;
  if(passage){
    if(abs(q.y)<.05&&abs(q.x-pilotCentre)<.17){
      return pinholeAt(x,q,pilotHole(q),3.6-x.y,pilotRadius,.0015)*max(0.,dot(toSun,normal));
    }
    if(abs(q.x)>.8||abs(q.y)>.2)return 0.;
  }else{
    if(opening==0.||abs(q.y)>2.94||abs(q.x)>3.2)return 0.;
    if(s<0.&&(length(q)>1.35||behindScreen(x,slope)))return 0.;
  }
  float result=0.;
  for(int i=0;i<32;i++){
    vec2 l=slopes[i];
    vec2 foot=x.xz-s*x.y*l-center;
    vec2 top=foot+(l-slope)*(passage?3.6:15.);
    float a=passage?float(all(lessThan(abs(top),slitRadius))):aperture(top,.001);
    if(a<=0.)continue;
    a*=visible(x,i,s);
    if(s<0.)a*=mirror(foot)*visible(vec3(foot.x,0.,foot.y+focus.y),i,1.);
    result+=a*max(0.,dot(normal,normalize(vec3(l.x,s,l.y))));
  }
  return result/32.;
}
float shaft(vec3 x,float s,int i){
  if(eclipse.x>.999) return projection(x,s,0.)+(s>0.?perforations(x,0.):0.);
  vec2 q=x.xz-focus-x.y*s*slopes[i];
  float a=aperture(q+15.*(slopes[i]-slope),.003);
  if(a<.001)return 0.;
  if(s<0.){
    a*=mirror(q);
    if(a<.001||behindScreen(x,slopes[i]))return 0.;
    a*=visible(x,i,s);
    x=vec3(q.x,0.,q.y+focus.y);
  }
  return a*visible(x,i,1.);
}
float fog(vec3 x){
  vec3 uv=(x+vec3(15.,0.,19.))/vec3(30.,15.,38.);
  if(abs(x.z)>=19.)return 0.;
  vec2 states=texture(cloud,uv).rg;
  return mix(states.x,states.y,cloudBlend);
}
// Chord length inside the sheared rectangular shaft.
float slitHaze(vec3 o,vec3 d,float distanceToSurface){
  vec3 start=o-vec3(.62*o.y+slitFoot.x,1.8,slitFoot.y);
  vec3 dir=d-vec3(.62*d.y,0.,0.);
  vec3 radius=vec3(slitRadius.x+.023,1.8,slitRadius.y+.023);
  vec3 inv=1./mix(dir,vec3(.000001),lessThan(abs(dir),vec3(.000001)));
  vec3 a=(-radius-start)*inv,b=(radius-start)*inv;
  vec3 lo=min(a,b),hi=max(a,b);
  float near=max(0.,max(lo.x,max(lo.y,lo.z)));
  float far=min(distanceToSurface,min(hi.x,min(hi.y,hi.z)));
  if(far<=near)return 0.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float lit=0.;
  for(int i=0;i<20;i++){
    vec3 x=o+d*mix(near,far,(float(i)+jitter)/20.);
    lit+=slit(x)*visible(x,(7*i+int(jitter*32.))%32,1.);
  }
  return .011*lit*(far-near)*exp(-.03*near);
}
`;
const rays =
  optics +
  `
// Limit the scattering integral to the exact chord through each
// (sheared) cylinder. The camera may also be inside it.
float scatter(vec3 ro,vec3 rd,float len,float s,float jitter){
  vec2 o=ro.xz-focus-s*ro.y*slope, d=rd.xz-s*rd.y*slope;
  o.x-=2.07*(1.-alignment);
  float r=opening*mix(.81,2.77,alignment)+(s>0.?.101:.18);
  if(eclipse.z>0.)r=s>0.?2.73:2.08;
  else if(s<0. && alignment>.999)r=min(r,1.34);
  float a=max(dot(d,d),.000001), t=-dot(o,d)/a;
  vec2 closest=o+t*d;
  float disc=r*r-dot(closest,closest);
  if(disc<0.)return 0.;
  float span=sqrt(disc/a),lo=max(0.,t-span),hi=min(len,t+span);
  if(lo>=hi)return 0.;
  float stepSize=(hi-lo)/32.,sum=0.;
  float tau=lo*.021;
  for(int i=0;i<32;i++){
    vec3 pos=ro+rd*(lo+(float(i)+jitter)*stepSize);
    float water=fog(pos);
    float variation=noise(pos.xy*1.14+vec2(.51*pos.z,-seconds*.21+.78*pos.z));
    float extinction=.012+.032*water*(1.+variation*.91);
    float path=(15.-s*pos.y)*1.1766;
    float opticalDepth=extinction*stepSize;
    sum+=shaft(pos,s,(i*7+int(jitter*32.))%32)*exp(-tau-.021*path)*(1.-exp(-opticalDepth));
    tau+=opticalDepth;
  }
  // Mixture of isotropic and forward Henyey-Greenstein scattering.
  float cosine=dot(rd,normalize(vec3(.62,s,0.)));
  float g=.72;
  float phase=(1.-g*g)/pow(1.+g*g-2.*g*cosine,1.5);
  return sum*3.3*(.91+.09*phase);
}
float bathCentre(vec2 r){
  return r.y<0.?2.96:4.75;
}
vec4 atmosphere(vec3 ro,vec3 v,float dist,float opened){
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 color=vec3(0.);
  float liquid=0.,steam=0.;
  for(int i=0;i<16;i++){
    vec3 x=ro-v*((float(i)+jitter)*.0625*dist);
    float water=fog(x);
    liquid+=water;
    if(water>.01&&x.y<4.){
      vec2 parcel=x.xy+vec2(.38*x.z,-.24*seconds+.35*x.z);
      float billow=noise(parcel*1.22)+noise(parcel*3.1)*.52;
      float distanceToBath=length(max(abs(abs(x.xz)-vec2(bathCentre(x.xz),8.5))-vec2(1.1,6.1),vec2(0.)));
      steam+=water*exp(-1.4*x.y-1.6*distanceToBath)*max(0.,.78+billow*2.);
    }
  }
  float haze=exp(-dist*(.012+liquid*.0020));
  color=mix(vec3(.019,.043,.058)*(.18+.82*opened),color,haze);
  float clear=exp(-steam*dist*.020);
  color=mix(vec3(.09,.112,.12)*(.1+.9*opened),color,clear);
  if(opening>.001||eclipse.z>0.)color+=sun*(scatter(ro,-v,dist,1.,jitter)+scatter(ro,-v,dist,-1.,jitter));
  color+=sun*slitHaze(ro,-v,dist);
  return vec4(color,clear*haze);
}
`;

// Continue the air across the open doorway even where the visible surface
// belongs to a different room. The destination colour gets attenuated once.
export const entranceAir =
  rays +
  `
void main(){
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  gl_FragColor=atmosphere(ro,normalize(ro-p),length(ro-p),opening*opening*mix(.38,1.,alignment));
}`;

export const fragmentShader =
  rays +
  `
${finishes}
vec3 lamp(vec3 at,vec3 nn,vec3 view,float size){
  vec3 l=at-p;
  float d2=dot(l,l);
  vec3 dir=normalize(l);
  float highlight=pow(max(0.,dot(nn,normalize(dir+view))),40.);
  return (max(0.,dot(dir,nn))+.03+highlight*.5)*vec3(size/(size+d2));
}
${theatre}
${glass}
// Through a bevelled light well. A grazing view sees the reveal.
vec3 well(vec2 q,vec3 dir,bool roundWell){
  float depth=roundWell?.72:.25;
  vec2 top=q+depth*(dir.xz/max(.001,dir.y)-slope);
  vec2 edge=abs(top)-slitRadius;
  float hit=roundWell?length(top)-3.10:max(edge.x,edge.y);
  vec3 lining=vec3(.91,.70,.46)*(.54+.94*exp(-abs(hit)*3.));
  vec3 daylight=vec3(2.85,2.7,2.35)*(.85+.4*dir.y);
  daylight+=sun*75.*solarRadiance(dir,.08);
  return mix(daylight,lining,smoothstep(-.005,.005,hit));
}
${waves}
${skin}
uniform sampler2D bed;
vec3 underWater(vec2 r,vec3 v,vec3 normal,float wave,vec3 indirect){
  vec3 ray=refract(-v,normal,etaWater);
  vec2 center=vec2(sign(r.x)*bathCentre(r),sign(r.y)*8.5);
  vec2 side=vec2(1.08,6.04);
  vec2 range=bankDistances(r-center,side,ray.xz);
  float toFloor=-(waterDepth+wave)/ray.y;
  float dist=min(toFloor,min(range.x,range.y));
  vec3 hit=vec3(r.x,wave,r.y)+ray*dist;
  vec2 q=hit.xz;
  // Lay out the vertical west bank along the same atlas as the bed.
  bool floorHit=toFloor<=dist;
  bool west=ray.x<0.&&range.x<=dist;
  if(west)q.x-=waterDepth+hit.y;
  vec2 uv=floorHit?hit.xz:vec2(range.x<range.y?hit.z:hit.x,hit.y);
  vec2 edges=min(fract(uv*2.),1.-fract(uv*2.))*.5;
  float joint=smoothstep(.001,.0035+length(fwidth(uv))*.56,min(edges.x,edges.y));
  float pores=.24*noise(uv*65.)+.19*noise(uv*21.)+.27*noise(uv*3.1);
  vec3 rock=vec3(.143,.228,.226)*(.48+.52*joint)*(1.+pores);
  vec3 light=indirect*(floorHit?.75:.43);
  if(r.y<0.&&(opening>0.||eclipse.z>0.)&&(floorHit||west)){
    vec2 sampleAt=atlasPoint(q,sign(r.x));
    if(abs(sampleAt.y-.5)<.49){
      float lod=clamp(log2(1.+length(fwidth(q))*96.),.34,2.1);
      vec3 brighter=textureLod(bed,sampleAt,lod).rgb;
      light+=sun*5.25*brighter;
    }
  }
  vec3 attenuation=exp(-vec3(.44,.19,.124)*dist);
  return rock*light*attenuation+(1.-attenuation)*vec3(.042,.083,.086)*indirect;
}

// Follow the specular ray to the ceiling or a wall. Project that point
// into the planar reflection, rather than scrolling a noise displacement.
vec3 waterImage(vec3 x,vec3 ray,vec2 screen){
  if(ray.y<=0.)return textureLod(reflectedFloor,screen,.62).rgb;
  vec3 t=(vec3(15.,15.,19.)-sign(ray)*x)/max(abs(ray),vec3(.0000001));
  float lengthToRoom=min(t.x,min(t.y,t.z));
  vec3 hit=x+ray*lengthToRoom;
  vec4 c=projectionMatrix*viewMatrix*vec4(hit.x,-hit.y,hit.z,1.);
  vec2 uv=c.xy/max(.01,c.w)*.5+.5;
  uv.x=1.-uv.x;
  vec2 edge=min(uv,1.-uv);
  float support=smoothstep(0.,.065,min(edge.x,edge.y))*smoothstep(.0,.06,ray.y);
  vec3 distant=textureLod(reflectedFloor,mix(screen,uv,support),.62).rgb;
  if(abs(hit.y-15.)<.003 && opening>0.){
    vec2 q=hit.xz-focus-15.*slope;
    float visible=aperture(q,.048);
    if(visible>0.)distant=mix(distant,well(q,ray,true)*exp(-.022*lengthToRoom),visible*.87);
  }
  return distant;
}
void main(){
  int kind=int(surface.w+.5);
  bool liquidSurface=kind==12;
  if(liquidSurface)kind=3;
  bool garment=kind==6||kind==11;
  if(kind==11)kind=1;
  vec3 nn=normalize(n), v=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  if(pass==2)ro=mix(ro,p,(-18.61-ro.z)/(p.z-ro.z));
  if(pass==5)ro=mix(ro,p,(analyzer-ro.x)/(p.x-ro.x));
  if(pass==3)ro=mix(ro,p,max(-ro.y/(p.y-ro.y),(-18.61-ro.z)/(p.z-ro.z)));
  float dist=length(ro-p);
  vec2 uv=p.xz;
  if(abs(nn.x)>.6)uv=p.zy;
  else if(abs(nn.z)>.6)uv=p.xy;
  if(kind==9||kind==10)uv=materialPoint.zy;
  vec2 tile=vec2(2.,1.25);
  if(kind==3)tile=vec2(1.5);
  vec3 base=surface.rgb;
  float coarse=noise(uv*1.6)*.23+noise(uv*8.)*.14;
  float grit=noise(uv*74.)*.19+coarse;
  bool stone=kind==0||kind==3||kind==5||kind==7||kind==8||kind==10;
  Finish finish=Finish(vec3(1.),0.,.6,0.);
  if(stone){
    float polish=kind==3?.88:kind==8?.52:.16;
    finish=limestone(uv,tile,polish,kind==8?0.:1.);
    // The entrance still shows the board grain and recessed ties of
    // cast concrete. The honed stone inside has no formwork holes.
    if(kind==0&&p.z>=18.96){
      float streak=noise(uv*vec2(83.,1.7))*.16;
      float holes=1.-smoothstep(.013,.023,length(abs(fract(uv/tile)-.5)*tile-vec2(.32,.18)));
      finish.colour*=max(.05,1.+grit*.73+streak)*(1.-.77*holes);
      finish.height+=.001*streak-.004*holes;
    }
  }else if(kind==1)finish=bronze(uv);
  base*=finish.colour;
  nn=relief(p,nn,finish.height);
  float floorR=length(p.xz-focus);
  float opened=opening*opening*mix(.38,1.,alignment);
  float lunar=eclipse.w;
  float through=opened+.084*lunar+.016*eclipse.z;
  float occ=(.42+.58*smoothstep(0.,1.5,min(15.-abs(p.x),19.-abs(p.z))));
  if(kind==3||kind==8){
    float dz=min(abs(p.z+16.),min(abs(p.z-13.),min(abs(p.z-17.),abs(p.z-8.))));
    occ*=.16+.84*smoothstep(.86,2.25,max(abs(abs(p.x)-10.7),dz));
    occ*=.35+.65*smoothstep(.06,.48,length(p.xz-eye.xz));
  }else occ*=.38+.62*smoothstep(0.,.86,p.y);
  // Small lift for dark adaptation, strongest before the main iris opens.
  vec3 light=sky*(.04+.027*opened)*(.75+.25*nn.y);
  // Approximate diffuse return from the sunlit floor and fluted wall.
  light+=sun*opened*(lamp(vec3(2.07*(1.-alignment),.3,-7.5),nn,v,9.)*2.1
                  +lamp(vec3(-6.48,11.,-7.5),nn,v,5.)*alignment*1.25);
  light+=sky*opened*lamp(vec3(9.3+2.07*(1.-alignment),15.,-7.5),nn,v,9.)*1.5;
  if(eclipse.x>0.&&kind!=9&&kind!=10){
    light+=sun*lunar*(lamp(vec3(-6.48,10.7,-7.5),nn,v,5.)*.26+lamp(vec3(0.,.3,-7.5),nn,v,1.8)*.21);
    light+=sun*eclipse.z*lamp(vec3(0.,.32,-7.5),nn,v,6.)*.053;
  }
  light+=bays.y*vec3(1.,.87,.69)*lamp(vec3(13.18,2.8,clamp(p.z,-5.,5.)),nn,v,2.)*.72;
  if(garment){
    // Warm floor return seen in the north mirror by the visitor's
    // mask. Only the part projected inside the circular glass contributes.
    vec3 other=vec3(0.,.86,-29.72);
    vec3 d=other-p;
    vec2 hit=p.xy+d.xy*(-18.61-p.z)/min(-.01,d.z);
    float facing=1.-smoothstep(2.65,4.1,distance(hit,vec2(-10.56,3.8)));
    float wallFill=1./(1.+.096*dot(p.xz-vec2(-10.56,-18.61),p.xz-vec2(-10.56,-18.61)));
    float arc=clamp(dot(nn,normalize(d)),0.,1.);
    light+=sky*.048*(.63+.37*nn.y);
    light+=vec3(1.,.817,.62)*(.12+.88*through)*
      (.205*facing*arc+.099*wallFill*(.25+.75*arc));
    if(kind==6){
      float sheen=pow(max(0.,1.-dot(nn,v)),3.);
      base*=1.+.08*noise(materialPoint.xy*471.);
      if(base.r<.52)base+=sheen*.11;
    }
  }
  // Diffuse return from the passage reaches the first rows of stone
  // through the open doorway, with its width set by the moving leaves.
  if(p.z<19.&&gate>0.){
    float reach=gate+.32*max(0.,19.-p.z);
    light+=sun*lamp(vec3(-.25,1.7,19.5),nn,v,7.)*gate*.52*
      (1.-smoothstep(.65*reach,1.35*reach,abs(p.x)));
  }
  light*=occ;
  // A fixed slit through the roof sieves the same sunlight into the passage.
  if(p.z>18.99){
    float contact=smoothstep(.02,.42,min(2.54-abs(p.x),3.64-p.y));
    light=sky*.042+sun*lamp(vec3(-.84,.26,21.32),nn,v,.9)*1.5;
    light+=sky*lamp(vec3(1.39,3.57,21.32),nn,v,1.4)*.83;
    light*=.31+.69*contact;
    if(kind==3){
      float wet=smoothstep(-.095,.06,noise(p.xz*vec2(2.2,5.1))*.28+coarse);
      base*=.88-.49*wet;
      grit*=1.8-1.6*wet;
    }
  }
  if(bays.x>.001){
    float on=smoothstep(0.,1.,bays.x);
    if(p.x>-14.87)light+=on*lamp(vec3(-14.69,1.8,0.),nn,v,6.1)*vec3(.39,.335,.28);
    if(p.x<originX-.03)light+=on*vec3(projector(0,nn),projector(1,nn),projector(2,nn))*1.28;
  }
  float direct=irradiance(p,nn,1.);
  float returned=irradiance(p,nn,-1.);
  // Absorption and scattering act over both segments of the reflected path.
  float h=p.z>19.?3.6:15.;
  vec3 indirect=light;
  light+=sun*7.5*(direct*exp(-.02471*(h-p.y))+returned*exp(-.02471*(15.+p.y)));
  vec3 color=base*light;
  if(garment){
    vec3 reflected=reflect(-v,nn);
    vec3 image=normalize(vec3(0.,1.4,-29.72)-p);
    float accent=pow(max(0.,dot(image,reflected)),17.);
    float grazing=pow(max(0.,1.-dot(v,nn)),4.);
    color+=sun*through*(kind==1?base*.36:vec3(.014))*(accent+.21*grazing);
  }
  if((stone||kind==1)&&direct>0.){
    float f0=kind==1?.51:.039;
    float r=glossLobe(nn,v,toSun,finish.roughness);
    color+=mix(vec3(1.),base,float(kind==1))*f0*r*direct*sun*5.2;
  }
  vec2 screen=(projectionMatrix*viewMatrix*vec4(p,1.)).xy;
  screen=.5+.5*screen/(-(viewMatrix*vec4(p,1.)).z);
  screen.x=1.-screen.x;
  if(kind==3&&pass!=5){
    float mirror=1.-step(1.2,floorR);
    float fresnel=.037+.26*pow(1.-abs(v.y),5.);
    vec2 shift=(nn.xz*.19+vec2(grit*.005,grit*.011))*(1.-mirror);
    float mip=(1.-mirror)*clamp(2.+5.*(finish.roughness-.34),0.,4.);
    vec3 refl=textureLod(reflectedFloor,screen+shift,mip).rgb;
    fresnel*=1.-.86*finish.grout;
    if(p.z>19.)refl=min(refl,vec3(.29,.215,.142));
    color=mix(color,refl,fresnel);
    if(floorR<1.28){
      vec2 m=p.xz-focus;
      float joint=abs(cos(3.*atan(m.y,m.x)))*floorR/3.;
      float aa=max(.0004,.5*fwidth(joint)),edgeAA=max(.0004,.5*fwidth(floorR));
      float rib=1.-smoothstep(.006-aa,.006+aa,joint);
      float rim=smoothstep(1.2-edgeAA,1.2+edgeAA,floorR);
      vec3 brass=vec3(.145,.065,.016)*light*(.72+.35*grit);
      vec3 glass=refl*.84+vec3(.0015)*light;
      color=mix(mix(glass,brass,max(rim,rib)),color,smoothstep(1.235-edgeAA,1.235+edgeAA,floorR));
    }
    if(liquidSurface){
      vec2 r=p.xz;
      vec3 wave=elevation(r);
      vec3 normal=normalize(vec3(wave.x,1.,wave.z));
      vec2 ripple=normal.xz;
      vec3 water=waterImage(vec3(r.x,wave.y,r.y),reflect(-v,normal),screen);
      float thickness=filmThickness(r,ripple);
      vec3 film=coating(abs(dot(v,normal)),thickness);
      color=mix(underWater(r,v,normal,wave.y,indirect),water,film);
    }
  }
  if(kind==4)color=texture2D(reflectedWall,screen).rgb*.88;
  if(kind==1){
    vec3 dir=reflect(-v,nn);
    vec3 spec=normalize(vec3(9.3,15.,-7.5)-p);
    float sheen=glossLobe(nn,v,spec,finish.roughness+.14);
    float returnGloss=glossLobe(nn,v,normalize(vec3(-6.48,11.,-7.5)-p),.53);
    color+=base*(.003+.013*pow(1.-min(1.,abs(dot(v,nn))),3.)+
      (.11*pow(max(0.,dot(dir,spec)),12.)+.62*sheen+.23*returnGloss)*through);
  }
  if(kind==7){
    vec2 q=p.xz-slitFoot-3.6*slope;
    if(slit(p)>.5)color=well(q,-v,false);
    if(abs(q.x-pilotCentre)<.17&&abs(q.y)<.1){
      float aa=max(.0004,.5*length(fwidth(q)));
      color+=sun*(2.+64.*solarRadiance(-v,.08))*
        (1.-smoothstep(pilotRadius-aa,pilotRadius+aa,distance(q,pilotHole(q))))*min(1.,pilotRadius/aa);
    }
  }
  if(kind==2){
    float power=p.x>0.?bays.y:bays.x;
    color=base*smoothstep(0.,1.,power);
    if(p.x>0.){
      // A ground diffuser on edge-supported panels. Light spreads
      // between the flutes and falls off near their opaque gaskets.
      float seam=abs(fract((p.z+1.8)/1.8)-.5)*1.8;
      float joint=1.-smoothstep(.006,.011+fwidth(p.z),seam);
      float falloff=smoothstep(0.,.5,min(2.8-abs(p.y-2.9),5.4-abs(p.z)));
      float rolloff=.66+.34*falloff;
      float flutes=.88+.12*cos(3.14159*p.z/.225);
      float grain=.009*noise(p.zy*157.)+.03*noise(p.zy*9.);
      color*=(2.91*rolloff*flutes+grain)*(1.-.91*joint);
    }else{
      float z=1.45*round(p.z/1.45);
      float off=length(-v.zy/min(-.01,v.x)-axis(z));
      color*=2.6+7.5*(1.-smoothstep(.33,.56,off));
    }
  }
  if(kind==5){
    vec2 q=p.xz-focus-15.*slope;
    float r=length(q);
    if(r<3.12){
      vec2 relative=q-vec2(2.07*(1.-alignment),0.);
      float a=atan(relative.y,relative.x);
      float blade=fract(12.*a/6.283185+2.*length(relative)+opening+.5*alignment);
      color=(.05+.95*opened)*vec3(.082,.069,.053)*(.62+blade*.35)*smoothstep(0.,.035,blade);
      if(r>2.96)color*=.27;

      if(opening>0.&&aperture(q,.005)>.5)color=well(q,-v,true);
      if(eclipse.z>0.&&r<eclipse.z*2.72){
        vec2 hole=holeCentre(q);
        float local=distance(q,hole);
        float aa=max(.0004,.5*length(fwidth(q)));
        color=vec3(.014,.011,.008)*(.63+.21*cos(r*43.)+.21*noise(p.xz*87.));
        if(local<.031)color=vec3(.027,.017,.007);
        color+=sun*(1.1+70.*solarRadiance(-v,.08))*(1.-smoothstep(bore-aa,bore+aa,local))*min(1.,bore/aa);
        float axis=length(vec2(q.x*.85,q.y));
        if(axis<.48)color=vec3(.082,.054,.024)*(.17+.5*abs(cos(axis*52.)));
        if(axis<.22)color=vec3(.004,.006,.007);
        if(axis<.053){
          vec2 sunPoint=vec2(dot(-v,across),-v.z)/(field*max(.001,dot(-v,toSun)));
          color=vec3(.039,.066,.082)+eclipse.w*sun*(.24+86.*solarDisc(sunPoint,.055));
        }
      }
    }
  }
  vec4 path=atmosphere(ro,v,dist,through);
  vec3 front;
  color=color*transmission(ro,p,front)*path.a+path.rgb;
  if(pass==0&&front.x>0.&&ro.x<analyzer){
    // Air to low-iron glass, s and p. The reflected view is clipped
    // at this same plane, so it includes a reflection of the visitor.
    float c=abs(v.x),g=sqrt(1.52*1.52+c*c-1.);
    float rs=(c-g)/(c+g);
    float rp=(2.3104*c-g)/(2.3104*c+g);
    float f=.5*(rs*rs+rp*rp);
    float atten=exp(-.022*length(ro-front));
    color=mix(color,texture2D(reflectedGlass,screen).rgb*atten+path.rgb,f);
  }
  if(bays.x>.001){
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    color+=lanternAir(ro,-v,dist,jitter);
  }
  gl_FragColor=vec4(color,1.);
}`;

// Share aperture and shadow tests with the room. Dust moves in world space,
// including when viewed from behind either mirror.
export const dustVertex = `
  uniform float seconds;
  uniform float pixelHeight;
  centroid varying vec3 p;
  varying float intensity;
  void main(){
    float phase=position.x*23.+position.z*137.;
    p=position;
    p.y=mod(p.y-seconds*(.025+.015*cos(phase)),p.z>19.?3.6:15.);
    p.x+=.22*sin(seconds*.41+phase);
    p.z+=.16*cos(seconds*.37+p.y+phase);
    vec4 eyeSpace=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eyeSpace;
    float size=pixelHeight*(.009+.005*sin(phase))/max(.05,-eyeSpace.z);
    gl_PointSize=clamp(size+1.3,1.5,8.);
    intensity=min(1.,size)*smoothstep(.1,.8,-eyeSpace.z)*(.5+.45*sin(phase));
  }`;
export const dustFragment =
  optics +
  `
  varying float intensity;
  void main(){
    float a=shaft(p,1.,0)+shaft(p,-1.,0)+slit(p)*visible(p,0,1.);
    float edge=max(0.,1.-2.*length(gl_PointCoord-.5));
    gl_FragColor=vec4(sun*3.8,edge*edge*intensity*a);
  }`;
