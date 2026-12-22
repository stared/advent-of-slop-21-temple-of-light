import * as T from 'three';
import { vertexShader } from './light.ts';
import { directions, tilt } from './sun.ts';
import { roof, incidence, spectrum, low, high } from './grating.ts';
import { cloister } from './return.ts';

const fragment = `
varying vec3 p,n;
varying vec4 surface;
uniform vec3 eye;
uniform mat4 projectionMatrix;
uniform sampler2D grain, reflectedFloor, integral;
uniform highp sampler2DShadow solarDepth;
uniform int pass;
uniform float seconds, alignment, gap;
uniform vec2 angles[32],slopes[32];
uniform highp sampler3D cloud;
uniform float cloudBlend;

const vec3 slit=vec3(${roof.x}.,${roof.y}.,${roof.z});
const float width=${roof.width}, halfLength=${roof.length / 2}.;
const float period=${roof.period}., solar=${incidence};
const vec3 sun=vec3(1.,.839,.66);
const vec3 sky=vec3(.36,.60,.82);

float noise(vec2 q){return texture2D(grain,q/512.).r-.5;}
vec3 integralTo(float nm){
  float index=clamp(nm-${low}.,0.,${high - low}.);
  int i=min(${high - low - 1},int(index));
  return mix(texelFetch(integral,ivec2(i,0),0).rgb,
    texelFetch(integral,ivec2(i+1,0),0).rgb,index-float(i));
}
float sinX(float dx,float h){return dx*inversesqrt(max(.0000001,dx*dx+h*h));}
vec3 band(vec3 q){
  float h=max(.0001,slit.y-q.y), dx=q.x-slit.x;
  float shortEdge=period*(solar+sinX(dx-.5*width,h));
  float longEdge=period*(solar+sinX(dx+.5*width,h));
  return integralTo(longEdge)-integralTo(shortEdge);
}
float sight(vec3 q,int i,bool disperse){
  vec2 rel=q.xz-eye.xz-(q.y-.9)*(disperse?angles[i]:slopes[i]);
  if(disperse)rel.x*=(slit.y-.9)/max(.001,slit.y-q.y);
  vec2 uv=rel/vec2(2.56,1.44)+.5;
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return 1.;
  vec2 tile=vec2(i%8,i/8);
  return texture(solarDepth,vec3((uv+tile)/8.,.5-.5*(q.y-.9)-.0018));
}
// Project a uniformly bright solar disc onto the normal of a slit edge.
// Its segment area is the visible fraction. Near the diverging order
// the penumbra widens in proportion to the true slanted distance.
float fraction(float side,float radius){
  float t=clamp(side/max(.00001,radius),-1.,1.);
  return (acos(t)-t*sqrt(max(0.,1.-t*t)))/3.14159265;
}
float lateral(vec3 q,float distanceToRoof){
  return fraction(abs(q.z-slit.z)-halfLength,.004625*distanceToRoof);
}
float visibility(vec3 q,bool disperse){
  float result=0.;
  float h=slit.y-q.y;
  bool check=q.y<1.88 && abs(q.z-eye.z)<.83 && abs(q.x-eye.x)<2.78;
  vec2 local=q.xz-slit.xz;
  if(!check){
    float edge=lateral(q,length(slit.xy-q.xy));
    return disperse?edge:edge*fraction(abs(local.x+.62*h)-.5*width,.00640*h);
  }
  for(int i=0;i<32;i++){
    vec2 offset=local+h*(disperse?angles[i]:slopes[i]);
    if(abs(offset.y)>halfLength||(!disperse&&abs(offset.x)>.5*width))continue;
    result+=check?sight(q,i,disperse):1.;
  }
  return result/32.;
}

vec3 irradiance(vec3 q,vec3 nn){
  float h=slit.y-q.y;
  if(h<.001 || abs(q.z-slit.z)>halfLength+.21)return vec3(0.);
  if(q.x>slit.x-width*.5){
    vec3 incoming=normalize(vec3(slit.x-q.x,h,0.));
    float irradiance=dot(incoming,nn)/max(.07,incoming.y);
    return 10.1*max(0.,irradiance)*exp(-.017*length(slit.xy-q.xy))*max(vec3(0.),band(q))*visibility(q,true);
  }
  if(abs(q.x-slit.x+.62*h)>.7)return vec3(0.);
  return sun*2.7*max(0.,dot(nn,normalize(vec3(.62,1.,0.))))*exp(-.021*h)*visibility(q,false);
}

// The solar disc broadens the edge of the undispersed footprint.
// Intersect the sheared slab with the sight line before integrating.
vec2 interval(float x,float v,float radius){
  float scale=1./(abs(v)<.00001?.00001:v);
  return -x*scale+vec2(-1.,1.)*abs(scale)*radius;
}
float density(vec3 q){
  vec3 coord=(q-vec3(16.,0.,-73.))/vec3(36.,22.,57.);
  vec2 states=texture(cloud,coord).rg;
  float wet=mix(states.r,states.g,cloudBlend);
  vec2 shift=vec2(.1,.14)*seconds;
  float eddy=noise(q.xy*.84+q.z*.38-.44*shift);
  return max(.05,.4+.78*wet+.5*eddy+.45*noise(q.zy*.27+.2*shift)+.16*noise(q.zy*4.12-.72*shift));
}
vec3 scatter(vec3 ro,vec3 rd,float limit){
  vec2 z=interval(ro.z-slit.z,rd.z,halfLength+.18);
  z=vec2(max(0.,z.x),min(limit,z.y));
  if(z.y<=z.x)return vec3(0.);
  vec2 cone=interval(ro.x-slit.x+.62*(slit.y-ro.y),rd.x-.62*rd.y,width*.5+.14);
  vec2 white=vec2(max(z.x,cone.x),min(z.y,cone.y));
  float zero=0.;
  if(white.y>white.x){
    float dd=(white.y-white.x)/12.;
    for(int i=0;i<12;i++){
      float t=white.x+(float(i)+.5)*dd;
      vec3 q=ro+t*rd;
      float h=max(.001,slit.y-q.y);
      float side=abs(q.x-slit.x+.62*h)-.5*width;
      float edge=.0061*h;
      float hit=fraction(side,edge)*lateral(q,1.1766*h);
      zero+=density(q)*hit*exp(-.016*(t+1.18*h))*dd;
    }
  }
  float forward=max(0.,dot(rd,normalize(vec3(.62,1.,0.))));
  vec3 result=sun*zero*(.056+.204*pow(forward,9.));
  if(max(ro.x+rd.x*z.x,ro.x+rd.x*z.y)<slit.x-.5*width)return result;
  float steps=(z.y-z.x)/32.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<32;i++){
    float t=z.x+(float(i)+jitter)*steps;
    vec3 q=ro+rd*t;
    vec2 up=slit.xy-q.xy;
    if(up.x>.5*width-.22*up.y || up.x<-.5*width-6.*up.y)continue;
    float dist=length(up);
    float forward=max(0.,dot(rd.xy,up)/max(.01,dist));
    float weight=steps*density(q)*lateral(q,dist)*exp(-.016*(t+dist))*(.15+.52*pow(forward,9.));
    result+=band(q)*weight*dist/max(.15,up.y);
  }
  return max(vec3(0.),result);
}

vec3 indirect(vec3 at,vec3 nn,float r){
  vec3 d=at-p;
  return vec3((.1+.9*max(0.,dot(normalize(d),nn)))*(r*r/(r*r+dot(d,d))));
}
void main(){
  vec3 nn=(gl_FrontFacing?1.:-1.)*normalize(n);
  vec3 v=normalize(cameraPosition-p);
  vec3 ro=cameraPosition;
  if(pass==1)ro=mix(ro,p,-ro.y/(p.y-ro.y));
  float distanceToEye=length(ro-p);
  int kind=int(surface.w+.5);
  vec2 uv=p.xz;
  if(abs(nn.x)>.67)uv=p.zy;
  else if(abs(nn.z)>.67)uv=p.xy;
  float coarse=.23*noise(uv*1.35)+.14*noise(uv*7.26)+.14*noise(uv*19.);
  float grain=coarse+noise(uv*92.)*.27+noise(uv*233.)*.3;
  vec2 tile=vec2(2.25,1.5);
  if(kind==2&&abs(p.z-slit.z)<7.501)tile=vec2(2.,1.25);
  vec2 panel=floor(uv/tile);
  float deposit=noise(uv*vec2(.41,.84)+panel*.76);
  float vein=noise(uv*vec2(3.41,7.44)+.91*deposit+panel);
  float flow=exp(-19.*abs(vein*.22+deposit+.11*coarse));
  float streak=noise(vec2(uv.x*17.,uv.y*.57)+.23*deposit);
  float pits=smoothstep(.22,.47,noise(uv*107.));
  grain+=deposit*.37+vein*.12+streak*.14-flow*.14-pits*.43;
  vec2 edge=abs(fract(uv/tile+.5)-.5)*tile;
  float joint=min(edge.x,edge.y);
  float seam=1.-smoothstep(.003,.008+length(fwidth(uv))*.58,joint);
  float bevel=1.-smoothstep(.007,.017+length(fwidth(uv))*.54,joint);
  vec3 base=surface.rgb*max(.15,1.+grain+noise(uv*vec2(.8,2.1))*.14);
  if(kind==0||kind==2){
    base*=1.-.67*seam-.21*bevel;
    base*=1.+noise(floor(uv/tile)*13.)*.18+noise(uv*vec2(46.,1.29))*.14;
  }
  float along=clamp(p.z,slit.z-halfLength,slit.z+halfLength);
  float central=1.-smoothstep(27.,33.,abs(p.z-slit.z));
  vec3 light=sky*(.022+.012*nn.y);
  light+=central*(
    sky*1.56*indirect(vec3(32.,21.9,along),nn,5.6)
    + sun*.76*indirect(vec3(18.36,.62,along),nn,4.35)
    + vec3(.08,.31,1.)*.34*indirect(vec3(41.,.6,along),nn,5.4)
    + vec3(.33,1.,.07)*.27*indirect(vec3(47.,.6,along),nn,4.8)
    + vec3(1.,.13,.034)*.49*indirect(vec3(51.5,4.,along),nn,5.4)
  );
  if(central<1.){
    light+=sky*.21*indirect(vec3(32.,2.4,p.z<-44.?-72.:-17.),nn,3.54);
    light+=vec3(.39,.46,.54)*.27*indirect(vec3(32.,1.96,p.z<-44.?-75.5:-13.5),nn,2.3);
    light+=sun*alignment*gap*.31*indirect(vec3(14.5,2.,-11.),nn,3.22);
  }
  float edgeAO=min(min(abs(p.x-16.),abs(52.-p.x)),min(abs(p.z+73.),abs(p.z+16.)));
  float occ=nn.y>.7?.39+.61*smoothstep(.03,1.45,edgeAO):.29+.71*smoothstep(0.,1.35,p.y);
  if(kind==2)occ*=.36+.64*smoothstep(.07,.53,length(p.xz-eye.xz));
  vec3 colour=base*(light*occ+irradiance(p,nn));
  if(kind==1)colour+=surface.rgb*(.015+.25*pow(1.-abs(dot(v,nn)),4.));
  if(kind==4){
    // Through the grating each viewing direction admits its own narrow
    // slice of the Sun. The rest of the window transmits diffuse sky.
    float lambda=period*(v.x+solar);
    float thin=1.-smoothstep(.003,.006,abs(v.z));
    float disc=1.-smoothstep(.0039,.0054,length(v+normalize(vec3(.62,1.,0.))));
    vec3 narrow=max(vec3(0.),integralTo(lambda+2.)-integralTo(lambda-2.));
    colour=sky*.64+sun*disc*74.+narrow*840.*thin;
  }
  if(kind==2||kind==3){
    vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
    vec2 screen=.5+.5*clip.xy/clip.w;
    screen.x=1.-screen.x;
    vec2 ripples=vec2(noise(uv*5.2+.22*seconds),noise(uv*4.15-.17*seconds));
    vec2 shift=kind==3?ripples*vec2(.015,.056):vec2(grain*.002,coarse*.009);
    vec3 reflection=texture2D(reflectedFloor,screen+shift).rgb;
    float grazing=pow(1.-abs(v.y),5.);
    float f=kind==3?.021+.979*grazing:(.035+.27*grazing)*(1.-.72*seam)*(.74+.52*deposit);
    colour=mix(colour,reflection,f);
  }
  float haze=exp(-distanceToEye*.016);
  vec3 air=vec3(.021,.036,.048)*(.16+.84*central);
  colour=mix(air,colour,haze);
  colour+=scatter(ro,-v,distanceToEye);
  gl_FragColor=vec4(colour,1.);
}`;
export function daylight(uniforms: Record<string, T.IUniform>) {
  const angles = directions.map(() => new T.Vector2());
  const gap = { value: 0 };
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: fragment,
    uniforms: { ...uniforms, integral: { value: spectrum() }, gap, angles: { value: angles } },
    side: T.DoubleSide,
  });
  const { structure, floor } = cloister(mat);
  const group = new T.Group();
  group.add(structure, floor);
  function prepare(x: number, opening: number) {
    gap.value = opening / 2.24;
    for (let i = 0; i < directions.length; i++) {
      const s = directions[i]!;
      const ax = roof.x + roof.width * ((i + 0.5) / directions.length - 0.5);
      const slope = (ax - x) / (roof.y - 0.9);
      angles[i]!.set(slope, s.y * Math.sqrt((1 + slope * slope) / (1 + tilt * tilt)));
    }
  }
  return { angles, group, prepare, floor, mat };
}
