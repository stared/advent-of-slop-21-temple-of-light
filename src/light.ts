export const vertexShader = `
attribute vec4 finish;
varying vec3 p, n;
varying vec4 surface;
void main(){
  surface=finish;
  n=mat3(modelMatrix)*normal;
  vec4 world=modelMatrix*vec4(position,1.);
  p=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

const optics = `
varying vec3 p,n;
varying vec4 surface;
uniform mat4 projectionMatrix;
uniform sampler2D grain, reflectedFloor, reflectedWall;
uniform mat4 shadowVP[3];
uniform sampler2D shadows[3];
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
  vec2 uv=(x.xz-eye.xz-s*(x.y-.9)*slopes[i])/vec2(2.56,1.44)+.5;
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return 1.;
  vec2 tile=vec2(i%8,i/8)+(s<0.?vec2(0.,4.):vec2(0.));
  return texture(solarDepth,vec3((uv+tile)/8.,.5-.5*s*(x.y-.9)-.0018));
}
float mirror(vec2 q){
  float angle=atan(q.y,q.x);
  float joint=length(q)*abs(cos(3.*angle))*.333333;
  return step(length(q),1.2)*step(.006,joint)*.84;
}
// Integrate the visible fraction of the Sun. Follow each sample back to
// the correct aperture, unfolding its path across the horizontal mirror.
float irradiance(vec3 x,vec3 normal,float s){
  bool passage=x.z>19.;
  if(passage&&s<0.)return 0.;
  vec2 center=passage?slitFoot:focus;
  vec2 q=x.xz-center-s*x.y*slope;
  if(passage){
    if(abs(q.x)>.8||abs(q.y)>.2)return 0.;
  }else{
    if(opening==0.||abs(q.y)>2.94||abs(q.x)>3.2)return 0.;
    if(s<0.&&(length(q)>1.35||x.x< -7.18))return 0.;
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
  vec2 q=x.xz-focus-x.y*s*slopes[i];
  float a=aperture(q+15.*(slopes[i]-slope),.003);
  if(a<.001)return 0.;
  if(s<0.){
    a*=mirror(q);
    if(a<.001||x.x< -7.18)return 0.;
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
  float r=mix(.81,2.77,alignment)+.155;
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
  if(opening>.001)color+=sun*(scatter(ro,-v,dist,1.,jitter)+scatter(ro,-v,dist,-1.,jitter));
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
vec3 lamp(vec3 at,vec3 nn,vec3 view,float size){
  vec3 l=at-p;
  float d2=dot(l,l);
  vec3 dir=normalize(l);
  float highlight=pow(max(0.,dot(nn,normalize(dir+view))),40.);
  return (max(0.,dot(dir,nn))+.03+highlight*.5)*vec3(size/(size+d2));
}
float projector(float z,mat4 vp,sampler2D tex,vec3 nn){
  vec3 l=vec3(-8.2,1.32,z)-p;
  vec2 aim=l.yz/l.x-vec2(-.33/6.7,z/6.7);
  float beam=1.-smoothstep(.32,.44,length(aim));
  if(beam==0.||bays.x<.001)return 0.;
  // The luminous squares are 15 cm across. Estimate a penumbra
  // from the distance between the visitor and the receiving wall.
  vec4 clip=vp*vec4(p,1.);
  vec3 uvz=.5+.5*clip.xyz/clip.w;
  float separation=max(0.,abs(p.x+8.2)/max(.2,abs(eye.x+8.2))-1.);
  float radius=.075*separation/(1.400415*clip.w);
  float occlusion=0.;
  for(int i=0;i<36;i++){
    vec2 samplePoint=(vec2(i%6,i/6)+.5)/3.-1.;
    float depth=texture2D(tex,uvz.xy+samplePoint*max(radius,.001)).r;
    occlusion+=step(depth+.00032,uvz.z)/36.;
  }
  return beam*max(0.,dot(nn,normalize(l)))*(1.-occlusion)*55./(1.+dot(l,l));
}
// Three wavelength samples in nanometres. Sum the internal reflections of
// an air / clear surface film / water stack for each linear polarization.
const vec3 lambda=vec3(635.,545.,455.);
vec3 layer(float a,float b,vec3 phase){
  vec3 interference=2.*a*b*phase;
  return (a*a+b*b+interference)/(1.+a*a*b*b+interference);
}
vec3 coating(float cosine,float thickness){
  float n=1.46, w=1.333;
  float c=max(cosine,.001),s2=1.-c*c;
  float f=sqrt(n*n-s2),g=sqrt(w*w-s2);
  vec3 phase=cos(12.56637*f*thickness/lambda);
  vec3 rs=layer((c-f)/(c+f),(f-g)/(f+g),phase);
  f/=n*n;g/=w*w;
  vec3 rp=layer((c-f)/(c+f),(f-g)/(f+g),phase);
  return (rs+rp)*.5;
}
// Deviatoric stress (sigma_zz - sigma_yy, 2 tau_zy) of a diametral point load.
// The hydrostatic term cancels. Average a small patch at each contact.
vec2 loadAt(vec2 r){
  float d2=max(dot(r,r),.0025);
  return abs(r.y)*vec2(r.x*r.x-r.y*r.y,2.*r.x*r.y)/(d2*d2);
}
vec3 transmission(vec3 from,vec3 to){
  if(max(from.x,to.x)<11.55||min(from.x,to.x)>13.01||abs(to.x-from.x)<.001)return vec3(1.);
  vec3 ray=(to-from)/(to.x-from.x);
  float count=0.;
  for(int j=0;j<2;j++){
    float plane=11.55+float(j)*1.46;
    if((plane-to.x)*(plane-from.x)>=0.)continue;
    vec3 hit=from+(plane-from.x)*ray;
    if(abs(hit.z)<5.4&&abs(hit.y-2.9)<2.82)count++;
  }
  if(count<.5)return vec3(1.);
  if(count<1.5)return vec3(.42);
  vec3 hit=from+(12.78-from.x)*ray;
  float panel=floor(hit.z/3.6+.5);
  vec2 q=vec2(hit.z-panel*3.6,hit.y-2.9)/1.63;
  if(length(q)>1.||abs(panel)>1.)return vec3(.001);
  vec2 stress=loadAt(q-vec2(0.,1.))+loadAt(q+vec2(0.,1.));
  float delta=length(stress);
  // Crossed axes at 45 degrees to the loading direction.
  float axis=stress.x/max(delta,.0001);
  float path=1./sqrt(1.-(1.-1./dot(ray,ray))/2.25);
  vec3 phase=3.141593*(305.+panel*135.)*delta*path/lambda;
  // Average a narrow distribution about each primary to suppress
  // unresolved high orders near the contact pads.
  vec3 fringe=.5-.5*cos(2.*phase)*exp(-.005*phase*phase);
  return .001+.35*axis*axis*fringe;
}
// Gravity waves on the evaporating channels, parameterized by k in rad/m.
// The surface gradient is shared by the viewing and incident rays.
vec3 waterNormal(vec2 r){
  vec2 k1=vec2(23.,8.),k2=vec2(-9.,31.),k3=vec2(13.,-16.);
  vec2 tilt=.062*normalize(k1)*cos(dot(k1,r)-sqrt(9.81*length(k1))*seconds)
          +.045*normalize(k2)*cos(dot(k2,r)-sqrt(9.81*length(k2))*seconds)
          +.034*normalize(k3)*cos(dot(k3,r)-sqrt(9.81*length(k3))*seconds);
  return normalize(vec3(tilt.x,1.,tilt.y));
}
vec2 toBed(vec2 r){
  vec3 ray=refract(normalize(vec3(-.62,-1.,0.)),waterNormal(r),1./1.333);
  return r-.48*ray.xz/ray.y;
}
vec3 bottom(vec2 r,vec3 v,vec3 normal,vec3 indirect){
  vec3 ray=refract(-v,normal,1./1.333);
  vec2 bed=r-.48*ray.xz/ray.y;
  vec2 center=vec2(sign(r.x)*bathCentre(r),sign(r.y)*8.5);
  vec2 side=abs(bed-center)-vec2(1.08,6.04);
  vec3 stone=vec3(.112,.177,.167)*(1.+.17*noise(bed*96.)+.31*noise(bed*7.));
  if(max(side.x,side.y)>0.)return stone*.38*indirect;
  if(r.y<0.&&r.x>0.&&r.x<3.6&&opening>0.){
    // Solve for the point on the moving surface illuminating this patch
    // of stone. The determinant gives the area expansion of a ray bundle.
    vec2 entry=bed+vec2(.207,0.);
    for(int i=0;i<5;i++)entry+=bed-toBed(entry);
    vec2 e=vec2(.004,0.);
    vec2 dx=toBed(entry+e)-toBed(entry-e);
    vec2 dz=toBed(entry+e.yx)-toBed(entry-e.yx);
    float gain=.000064/max(.000016,abs(dx.x*dz.y-dx.y*dz.x));
    float exposure=irradiance(vec3(entry.x,0.,entry.y),vec3(0.,1.,0.),1.);
    indirect+=sun*4.1*exposure*gain;
  }
  return stone*indirect;
}
// Through a bevelled light well. A grazing view sees the reveal.
vec3 well(vec2 q,vec3 dir,bool roundWell){
  float depth=roundWell?.72:.25;
  vec2 top=q+depth*(dir.xz/max(.001,dir.y)-slope);
  vec2 edge=abs(top)-slitRadius;
  float hit=roundWell?length(top)-3.10:max(edge.x,edge.y);
  vec3 lining=vec3(.91,.70,.46)*(.54+.94*exp(-abs(hit)*3.));
  vec3 daylight=vec3(2.85,2.7,2.35)*(.85+.4*dir.y);
  float angle=length(dir-normalize(vec3(.62,1.,0.)));
  daylight+=sun*75.*(1.-smoothstep(.00435,.00489,angle));
  return mix(daylight,lining,smoothstep(-.005,.005,hit));
}
void main(){
  int kind=int(surface.w+.5);
  vec3 nn=normalize(n), v=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  if(pass==2)ro=mix(ro,p,(-18.61-ro.z)/(p.z-ro.z));
  if(pass==3)ro=mix(ro,p,max(-ro.y/(p.y-ro.y),(-18.61-ro.z)/(p.z-ro.z)));
  float dist=length(ro-p);
  vec2 uv=p.xz;
  if(abs(nn.x)>.6)uv=p.zy;
  else if(abs(nn.z)>.6)uv=p.xy;
  vec2 tile=vec2(2.,1.25);
  if(kind==3)tile=vec2(1.5);
  vec2 edge=abs(fract(uv/tile+.5)-.5)*tile;
  float seam=min(edge.x,edge.y);
  float coarse=noise(uv*1.6)*.23+noise(uv*8.)*.14+noise(uv*28.)*.14;
  float fine=noise(uv*213.)*.35+noise(uv*74.)*.19;
  float grit=coarse+fine;
  vec3 base=surface.rgb;
  if(kind==0||kind==3||kind==5||kind==7){
    float streak=noise(uv*vec2(83.,1.7))*.115;
    float joint=1.-smoothstep(.003,.005+fwidth(seam),seam);
    float holes=1.-smoothstep(.013,.023,length(abs(fract(uv/tile)-.5)*tile-vec2(.32,.18)));
    base*=max(.05,1.+grit*1.35+streak*1.35+noise(floor(uv/tile)*13.)*.14)* (1.-.72*joint)*(1.-.75*holes);
  }else if(kind==1)base*=1.+grit*.45;
  else if(kind==8)base*=1.+grit*.7;
  float floorR=length(p.xz-focus);
  float opened=opening*opening*mix(.38,1.,alignment);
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
  light+=bays.y*vec3(1.,.87,.69)*lamp(vec3(13.18,2.8,clamp(p.z,-5.,5.)),nn,v,2.)*.72;
  // Skylight scattered back from the limestone picks out the mask.
  if(kind==6)light+=sky*opened*.18;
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
  if(p.x< -8.21&&bays.x>.001)light+=smoothstep(0.,1.,bays.x)*vec3(projector(-1.45,shadowVP[0],shadows[0],nn),
    projector(0.,shadowVP[1],shadows[1],nn),projector(1.45,shadowVP[2],shadows[2],nn))*1.55;
  float direct=irradiance(p,nn,1.);
  float returned=irradiance(p,nn,-1.);
  // Absorption and scattering act over both segments of the reflected path.
  float h=p.z>19.?3.6:15.;
  vec3 indirect=light;
  light+=sun*7.5*(direct*exp(-.02471*(h-p.y))+returned*exp(-.02471*(15.+p.y)));
  vec3 color=base*light;
  vec2 screen=(projectionMatrix*viewMatrix*vec4(p,1.)).xy;
  screen=.5+.5*screen/(-(viewMatrix*vec4(p,1.)).z);
  screen.x=1.-screen.x;
  if(kind==3){
    float mirror=1.-step(1.2,floorR);
    float fresnel=.037+.26*pow(1.-abs(v.y),5.);
    vec2 shift=vec2(fine,grit)*vec2(.009,.051)*(1.-mirror);
    vec3 refl=texture2D(reflectedFloor,screen+shift).rgb;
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
    if(abs(abs(p.x)-bathCentre(p.xz))<1.14&&abs(abs(p.z)-8.5)<6.1){
      vec2 r=p.xz;
      vec3 normal=waterNormal(r);
      vec2 ripple=normal.xz;
      vec3 water=texture2D(reflectedFloor,screen+ripple*vec2(.10,.24)).rgb;
      vec2 drift=r+vec2(.013,.027)*seconds;
      float thickness=clamp(210.+430.*noise(drift*.81+ripple*.18)+127.*noise(drift*2.7),0.,560.);
      vec3 film=coating(abs(dot(v,normal)),thickness);
      color=mix(bottom(r,v,normal,indirect),water,film);
    }
  }
  if(kind==4)color=texture2D(reflectedWall,screen).rgb*.88;
  if(kind==1){
    vec3 dir=reflect(-v,nn);
    float sheen=pow(max(0.,dot(dir,normalize(vec3(9.3,15.,-7.5)-p))),10.);
    color+=base*(.003+.013*pow(1.-abs(dot(v,nn)),3.)+sheen*opened*.68);
  }
  if(kind==7&&slit(p)>.5)color=well(p.xz-slitFoot-3.6*slope,-v,false);
  if(kind==2){
    float power=p.x>0.?bays.y:bays.x;
    color=base*3.8*smoothstep(0.,1.,power);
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
    }
  }
  vec4 path=atmosphere(ro,v,dist,opened);
  color=color*transmission(ro,p)*path.a+path.rgb;
  gl_FragColor=vec4(color,1.);
}`;

// Share aperture and shadow tests with the room. Dust moves in world space,
// including when viewed from behind either mirror.
export const dustVertex = `
  uniform float seconds;
  uniform float pixelHeight;
  varying vec3 p;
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
