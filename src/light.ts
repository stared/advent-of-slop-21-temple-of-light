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
uniform mat4 shadowVP[5];
uniform sampler2D shadows[5];
uniform float opening, gallery, gate;
uniform vec2 bays;
uniform int pass;
uniform vec3 eye;
const vec2 slope=vec2(.62,0.);
const vec3 sun=vec3(1.,.642,.28);
const vec3 sky=vec3(.18,.63,1.);

float noise(vec2 q){return texture2D(grain,q/512.).r-.5;}
float blocked(mat4 vp,sampler2D tex,vec3 point){
  vec4 v=vp*vec4(point,1.);
  vec3 uvz=.5+.5*v.xyz/v.w;
  if(any(lessThan(uvz,vec3(0.)))||any(greaterThan(uvz,vec3(1.))))return 0.;
  return step(texture2D(tex,uvz.xy).r+.00032,uvz.z);
}
// Intersect a parallel ray with the aperture plane, then test the
// shutter and the three fixed bands supporting the skylight.
float iris(vec2 q,float blur){
  float r=length(q);
  float mask=1.-smoothstep(-blur,blur,r-opening*2.52);
  mask*=smoothstep(.055-blur,.055+blur,abs(r-2.16));
  mask*=smoothstep(.04-blur,.04+blur,abs(r-1.94));
  if(r>1.91)mask*=smoothstep(.045-blur,.045+blur,min(abs(q.x),abs(q.y)));
  return mask;
}
float shaft(vec3 point,float s){
  vec2 q=point.xz-point.y*s*slope;
  float b=.008+.0047*(15.-s*point.y);
  float a=iris(q,b);
  if(a<.001)return 0.;
  if(s<0.){
    float edge=.005+.0047*point.y;
    a*=.84*(1.-smoothstep(1.2-edge,1.2+edge,length(q)));
    if(a<.001)return 0.;
    a*=1.-blocked(shadowVP[1],shadows[1],point);
    point=vec3(q.x,0.,q.y);
  }
  return a*(1.-blocked(shadowVP[0],shadows[0],point));
}
`;
export const fragmentShader =
  optics +
  `
// Limit the scattering integral to the exact chord through each
// (sheared) cylinder. The camera may also be inside it.
float scatter(vec3 ro,vec3 rd,float len,float s,float jitter){
  vec2 o=ro.xz-s*ro.y*slope, d=rd.xz-s*rd.y*slope;
  float r=s>0.?2.62:1.36;
  float a=max(dot(d,d),.000001), t=-dot(o,d)/a;
  vec2 closest=o+t*d;
  float disc=r*r-dot(closest,closest);
  if(disc<0.)return 0.;
  float span=sqrt(disc/a),lo=max(0.,t-span),hi=min(len,t+span);
  if(lo>=hi)return 0.;
  float stepSize=(hi-lo)/20.,sum=0.;
  for(int i=0;i<20;i++){
    vec3 pos=ro+rd*(lo+(float(i)+jitter)*stepSize);
    sum+=shaft(pos,s);
  }
  float forward=max(0.,dot(rd,normalize(vec3(.62,s,0.))));
  return min(sum*stepSize,6.)*(.115+.085*pow(forward,6.))*exp(-.033*lo);
}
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
  vec3 dx=vec3(0.,.008,0.),dz=vec3(0.,0.,.008);
  float occlusion=.25*(blocked(vp,tex,p-dx)+blocked(vp,tex,p+dx)
                      +blocked(vp,tex,p-dz)+blocked(vp,tex,p+dz));
  return beam*max(0.,dot(nn,normalize(l)))*(1.-occlusion)*55./(1.+dot(l,l));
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
  if(kind==0||kind==3||kind==5){
    float streak=noise(uv*vec2(83.,1.7))*.115;
    float joint=1.-smoothstep(.003,.005+fwidth(seam),seam);
    float holes=1.-smoothstep(.013,.023,length(abs(fract(uv/tile)-.5)*tile-vec2(.32,.18)));
    base*=max(.05,1.+grit*1.35+streak*1.35+noise(floor(uv/tile)*13.)*.14)* (1.-.72*joint)*(1.-.75*holes);
  }else if(kind==1)base*=1.+grit*.45;
  float floorR=length(p.xz);
  float opened=opening*opening;
  float occ=(.42+.58*smoothstep(0.,1.5,min(15.-abs(p.x),19.-abs(p.z))));
  if(kind==3){
    float dz=min(abs(abs(p.z)-17.),min(abs(abs(p.z)-12.),abs(abs(p.z)-6.95)));
    occ*=.16+.84*smoothstep(.86,2.25,max(abs(abs(p.x)-7.),dz));
    occ*=.35+.65*smoothstep(.06,.48,length(p.xz-eye.xz));
  }else occ*=.38+.62*smoothstep(0.,.86,p.y);
  vec3 light=sky*(.008+.052*opened)*(.75+.25*nn.y);
  // Approximate diffuse return from the sunlit floor and ceiling.
  light+=sun*opened*(lamp(vec3(0.,.3,0.),nn,v,9.)*1.95
                  +lamp(vec3(-9.3,14.7,0.),nn,v,5.)*1.25);
  light+=sky*opened*lamp(vec3(9.3,15.,0.),nn,v,9.)*1.5;
  float side=sign(p.x);
  light+=(.04+.96*gallery)*sky*lamp(vec3(side*13.8,9.,p.z),nn,v,3.)*.37;
  light+=(.03+.97*gallery)*sun*lamp(vec3(p.x,4.,17.65),nn,v,3.)*.7;
  light+=(.03+.97*gallery)*sky*lamp(vec3(side*7.,5.,-17.),nn,v,5.)*.47;
  light+=(.03+.97*bays.y)*sky*lamp(vec3(12.,2.8,clamp(p.z,-5.,5.)),nn,v,1.)*.6;
  vec2 radial=p.xy-vec2(0.,5.45);
  light+=sun*lamp(vec3(normalize(radial)*4.85+vec2(0.,5.45),-18.),nn,v,.8)*1.3;
  float z=abs(p.z)>12.?15.:9.;
  light+=sun*lamp(vec3(side*5.15,.42,sign(p.z)*z),nn,v,.4)*1.46;
  light*=occ;
  if(p.z>18.99){
    // Recessed lamps at each portal graze the rough formwork and wet floor.
    float station=20.+3.*clamp(floor((p.z-18.5)/3.),0.,6.);
    float contact=smoothstep(.02,.42,min(2.54-abs(p.x),3.64-p.y));
    light=sky*.033+sky*(lamp(vec3(0.,2.97,23.),nn,v,.7)+lamp(vec3(0.,2.97,32.),nn,v,.7))*2.4;
    light+=sun*lamp(vec3(side*1.84,.34,station),nn,v,.32)*1.6;
    vec2 center=vec2(side*gate,1.71);
    light+=sun*lamp(vec3(normalize(p.xy-center)*.96+center,19.99),nn,v,.28)*1.55;
    // The damp aggregate catches a fine grazing glint between the fixtures.
    float scratches=noise(vec2(uv.x*145.,uv.y*6.));
    base*=1.+scratches*.16+noise(uv*16.)*.2;
    if(kind==1||kind==8)base*=.69+.38*noise(uv*3.);
    light*=.26+.74*contact;
    if(kind==3){
      float wet=smoothstep(-.095,.06,noise(p.xz*vec2(2.2,5.1))*.28+coarse);
      base*=.88-.49*wet;
      grit*=1.8-1.6*wet;
    }
  }
  if(p.x< -8.21)light+=smoothstep(0.,1.,bays.x)*vec3(projector(-1.45,shadowVP[2],shadows[2],nn),
    projector(0.,shadowVP[3],shadows[3],nn),projector(1.45,shadowVP[4],shadows[4],nn))*1.85;
  vec3 l=normalize(vec3(.62,1.,0.));
  float incoming=shaft(p,1.)*max(0.,dot(nn,l));
  l.y=-l.y;
  float returned=shaft(p,-1.)*max(0.,dot(nn,l));
  light+=sun*14.*(incoming+returned);
  vec3 color=base*light;
  vec2 screen=(projectionMatrix*viewMatrix*vec4(p,1.)).xy;
  screen=.5+.5*screen/(-(viewMatrix*vec4(p,1.)).z);
  screen.x=1.-screen.x;
  if(kind==3){
    float mirror=1.-step(1.2,floorR);
    float fresnel=.065+.46*pow(1.-abs(v.y),5.);
    vec2 shift=vec2(fine,grit)*vec2(.009,.051)*(1.-mirror);
    vec3 refl=texture2D(reflectedFloor,screen+shift).rgb;
    color=mix(color,refl,fresnel);
    if(mirror>.5)color=refl*.84;
  }
  if(kind==4)color=texture2D(reflectedWall,screen).rgb*.88;
  if(kind==1){
    vec3 dir=reflect(-v,nn);
    float sheen=pow(max(0.,dot(dir,normalize(vec3(9.3,15.,0.)-p))),10.);
    color+=base*(.023+.102*pow(1.-abs(dot(v,nn)),3.)+sheen*opened*1.6);
  }
  if(kind==8)color=base*(.55+grit)*light;
  if(kind==7)color=base*1.55;
  if(kind==2){
    float power=.009+.62*gallery;
    if(p.x>14.6&&abs(p.z)<5.45&&p.y<5.7)power=.04+.96*smoothstep(0.,1.,bays.y);
    if(p.x< -8.1&&abs(p.x+8.2)<.1&&abs(p.z)<1.6)power=.02+.98*smoothstep(0.,1.,bays.x);
    if(p.z>19.||p.z< -18.1)power=1.;
    if(abs(p.x)<5.4&&p.y<.3)power=.23+.77*gallery;
    color=base*3.8*power;
  }
  if(kind==5){
    float receiver=length(p.xz+15.*slope);
    if(receiver<1.38)color=vec3(.77,.74,.66)*light;
    vec2 q=p.xz-15.*slope;
    float r=length(q);
    if(r<3.12){
      float a=atan(q.y,q.x);
      float blade=fract(12.*a/6.283185+2.*r+opening);
      color=vec3(.082,.069,.053)*(.62+blade*.35)*smoothstep(0.,.035,blade);
      if(r>2.65)color*=.27;
      if(abs(r-2.82)<.024)color=sun*4.;
      if(opening>0.&&iris(q,.005)>.5)color=vec3(2.4,4.,6.)+sun*75.*(1.-smoothstep(.004,.0053,length(-v-normalize(vec3(.62,1.,0.)))));
    }
  }
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float haze=exp(-dist*.026);
  color=mix(vec3(.011,.038,.057)*(.18+.82*opened),color,haze);
  if(opening>.001)color+=sun*(scatter(ro,-v,dist,1.,jitter)+scatter(ro,-v,dist,-1.,jitter));
  if(p.z>19.){
    color+=vec3(.008,.021,.036)*(1.-exp(-dist*.07));
    // Local haze gathers under the two caged overhead fittings.
    for(int i=0;i<2;i++){
      vec3 source=vec3(0.,3.02,23.+9.*float(i));
      vec3 nearPoint=ro-v*clamp(dot(ro-source,v),0.,dist);
      vec3 delta=(nearPoint-source)*vec3(1.25,1.07,2.);
      color+=sky*.145*exp(-dot(delta,delta));
    }
  }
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
    p.y=mod(p.y-seconds*(.025+.015*cos(phase)),15.);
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
    float a=shaft(p,1.)+shaft(p,-1.);
    float edge=max(0.,1.-2.*length(gl_PointCoord-.5));
    gl_FragColor=vec4(sun*3.8,edge*edge*intensity*a);
  }`;
