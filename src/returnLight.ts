import * as T from 'three';
import { intake, opal } from './cistern.ts';
import { frontBathX, frontWidth, poolLength, bathZ } from './wake.ts';
import { mapWidth, mapRows } from './escapedSun.ts';
import { opalWake } from './opalWake.ts';
import { arcLength } from './fibre.ts';

const area = intake.width * intake.length;
export const outletArea = Math.PI * opal.radius ** 2;
export const strandLength = arcLength(opal.z - intake.z, opal.x - intake.x);
export const delivered =
  intake.collection *
  intake.coupling *
  Math.exp(-strandLength * intake.loss) *
  (1 - intake.breakout) *
  intake.diffuser;
// The glass walk spans the gap between the two inner retaining walls.
// The conduit stays in the bed at -depth through the whole run.
export const crossing = {
  half: 0.54,
  halfLength: -bathZ - poolLength / 2,
  x: (intake.x + opal.x) / 2,
  glass: 0.048,
  index: 1.518,
};
// Loss per metre to the side windows, in addition to absorption.
// At arclength s the power still travelling is exp[-(loss+leakage)s].
export const leakage = -Math.log1p(-intake.breakout) / strandLength;
export const bedAlbedo = [0.71, 0.735, 0.691];
export const sourceCells = mapWidth;
export const sourceRange = Math.hypot(frontWidth / 2, poolLength / 2 - opal.z + 8.5);
// One optical pupil per channel. Rays that miss this rectangle stay
// in the north bath. Its surviving light is shared by the glass rim,
// the guide, absorption losses, and the diffusing end face.
export const receiver = `
const vec2 windowCentre=vec2(${intake.x},${intake.z});
const vec2 windowSize=vec2(${intake.width},${intake.length});
const vec2 opalCentre=vec2(${opal.x},${opal.z});
const float opalRadius=${opal.radius};
const float outletScatter=${(leakage * outletArea) / (6 * 0.0115 * intake.diffuser)};
const float guideLoss=${strandLength * (intake.loss + leakage)};
vec2 guidePosition(vec2 xz){
  float t=(xz.y-windowCentre.y)/(opalCentre.y-windowCentre.y);
  float x=mix(windowCentre.x,opalCentre.x,t*t*(3.-2.*t));
  return vec2(xz.x-x,t);
}
float fibreFraction(float s,float blur){
  float core=.0115;
  float strand=0.;
  for(int i=-1;i<=1;i++){
    float q=s-float(i)*.029;
    strand+=clamp(min(core,q+blur)-max(-core,q-blur),0.,2.*blur)/(2.*blur);
  }
  return strand;
}
const vec3 porcelain=vec3(${bedAlbedo.join(',')});
float entrancePort(vec2 q){
  vec2 edge=abs(q-windowCentre)-.5*windowSize;
  return step(max(edge.x,edge.y),0.);
}
`;
// Map the integral over the collecting face to the last mip. In
// particular, the transfer falls when a wave steers the light off the
// entrance or a visitor casts a shadow. Flux here is watts per pi in
// the same relative units as directSun.
const intercept =
  receiver +
  `
void main(){
  vec2 uv=gl_FragCoord.xy/vec2(128.,512.);
  vec2 at=windowCentre+(uv-.5)*windowSize;
  vec3 fromBed=textureLod(bed,bedUV(at),.4).rgb;
  gl_FragColor=vec4(fromBed,1.);
}`;

// Polar coordinates on the virtual diffuser, viewed from the bed.
// Projected solid angle / pi = -d(cos² theta) d(phi)/(2 pi).
// Work in cos² so that a very thin wet film still resolves grazing
// rays. Subtracting sin² from 1 there would lose the entire mantissa.
// At each incidence angle integrate the entire visible arc of the disc.
// Split the integral at grazing contact with the rim and at the critical
// angle. No assumption about a bright radius enters the calculation.
const kernel =
  receiver +
  `
uniform highp sampler2D capture;
uniform float waterHeight;
float projected(float radius, float height){
  return height*height/(radius*radius+height*height);
}
vec3 arc(float lo, float hi, float d, float h, bool full){
  if(hi<=lo) return vec3(0.);
  vec3 sum=vec3(0.);
  const int count=64;
  for(int j=0;j<count;j++){
    float s=mix(lo,hi,(float(j)+.5)/float(count));
    float c=sqrt(s);
    float r=h*sqrt(max(0.,1.-s))/c;
    float visibleArc=full?1.:acos(clamp((r*r+d*d-opalRadius*opalRadius)/max(1.e-10,2.*r*d),-1.,1.))/3.14159265;
    vec2 f=fresnelComponents(c,1./etaWater);
    sum+=visibleArc*dot(f,vec2(.5))*exp(-absorption*h/c);
  }
  return sum*(hi-lo)/float(count);
}
vec3 angles(float lo,float hi,float d,float h,bool full){
  float split=clamp(1.-etaWater*etaWater,lo,hi);
  return arc(lo,split,d,h,full)+arc(split,hi,d,h,full);
}
void main(){
  vec3 inputPower=textureLod(capture,vec2(.5),9.).rgb*sun*directSun*${area};
  vec3 L=inputPower*${delivered / outletArea};
  float x=gl_FragCoord.x-.5;
  float u=x/${sourceCells - 2}.;
  float d=u*u*${sourceRange};
  float h=max(.00001,2.*waterHeight);
  float nearEdge=projected(abs(d-opalRadius),h);
  float farEdge=projected(d+opalRadius,h);
  vec3 value=vec3(0.);
  if(x>${sourceCells - 2}.)value=L;
  else if(waterHeight>0.){
    vec3 portion=angles(farEdge,nearEdge,d,h,false);
    if(d<opalRadius)portion+=angles(nearEdge,1.,d,h,true);
    // Store response per unit radiance so a changing shadow only
    // scales the result. Keep the low-energy tail in half-float range.
    value=portion*1024.;
  }
  gl_FragColor=vec4(value,1.);
}`;

export const diffuserLight =
  receiver +
  opalWake +
  `
uniform highp sampler2D lightProfile;
uniform float waterHeight;
const vec2 westCentre=vec2(-${frontBathX},8.5);
const vec2 westHalf=vec2(${frontWidth / 2},${poolLength / 2});
bool isReturn(vec2 q){return q.x<0. && q.y>0.;}
vec3 radianceAtPort(){
  if(silverOpen<=0.||opening<=0.)return vec3(0.);
  return texelFetch(lightProfile,ivec2(${sourceCells - 1},0),0).rgb;
}
vec3 bedResponse(vec2 xz){
  float d=distance(xz,opalCentre);
  float index=sqrt(clamp(d/${sourceRange},0.,1.))*${sourceCells - 2}.;
  vec3 direct=textureLod(lightProfile,vec2((index+.5)/${sourceCells}.,.5/${mapRows + 1}.),0.).rgb;
  return max(vec3(0.),direct+perturbation(xz));
}
vec3 fromPort(vec2 xz){
  return bedResponse(xz)*radianceAtPort()/1024.;
}
// Side walls are many source radii from the opal. Use the projected
// area of the source and its virtual image above the interface.
vec3 bankResponse(vec3 site,vec3 inward,float height){
  vec2 q=opalCentre-site.xz;
  float up=max(0.,site.y+waterDepth);
  vec3 energy=vec3(0.);
  for(int j=0;j<2;j++){
    float v=j==0?up:2.*height-up;
    float r=length(vec3(q,v));
    float c=v/r;
    float f=j==0?1.:dot(fresnelComponents(c,1./etaWater),vec2(.5));
    energy+=f*c*max(0.,dot(q,inward.xz))*exp(-absorption*r)*opalRadius*opalRadius/(r*r*r);
  }
  return max(vec3(0.),energy*1024.+perturbation(site.xz-inward.xz*up));
}
vec3 onBank(vec3 site,vec3 inward,float height){
  return bankResponse(site,inward,height)*radianceAtPort()/1024.;
}
`;

export function returnLight(uniforms: Record<string, T.IUniform>, optics: string) {
  const capture = new T.WebGLRenderTarget(128, 512, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const profile = new T.WebGLRenderTarget(sourceCells, mapRows + 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const frame = new T.PlaneGeometry(2, 2);
  const camera = new T.OrthographicCamera();
  function stage(source: string, bindings: Record<string, T.IUniform>) {
    const mesh = new T.Mesh(
      frame,
      new T.ShaderMaterial({
        uniforms: bindings,
        depthTest: false,
        depthWrite: false,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: optics + source,
      }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }
  const receive = stage('uniform sampler2D bed;\n' + intercept, uniforms);
  const spread = stage(kernel, { ...uniforms, capture: { value: capture.texture } });
  return {
    profile,
    texture: profile.texture,
    draw(renderer: T.WebGLRenderer, collect: boolean, shape = true) {
      if (collect) {
        renderer.setRenderTarget(capture);
        renderer.render(receive, camera);
      }
      profile.viewport.set(0, 0, sourceCells, 1);
      profile.scissor.set(shape ? 0 : sourceCells - 1, 0, shape ? sourceCells : 1, 1);
      profile.scissorTest = true;
      renderer.setRenderTarget(profile);
      renderer.render(spread, camera);
    },
  };
}

// Radiance escaping the bath. With t = tan(theta_air), a ray
// travels laterally through a*t in air and w*t/sqrt(n²+(n²-1)t²)
// in water. Differentiate that same distance to project the finite
// flux onto stone above the rim. Use the dry limit without a surface.
export const escapeLight = `
vec3 emerging(vec3 site,vec3 normal,bool inside){
  if(opening<=0.||silverOpen<=0.||site.y<waterHeight-waterDepth)return vec3(0.);
  vec2 q=site.xz-opalCentre;
  float r=max(1.e-6,length(q));
  float w=waterHeight;
  float a=site.y+waterDepth-w;
  float n2=w>0.?1./(etaWater*etaWater):1.;
  // Solve for horizontal travel in air. An angle parameter t=tan(theta)
  // diverges at the waterline and can poison an entire glare pyramid.
  if(a<=0.)return vec3(0.);
  float x=r*a/(a+w*inversesqrt(n2));
  float jac=1.,m=a;
  for(int k=0;k<6;k++){
    m=length(vec2(sqrt(n2)*a,sqrt(n2-1.)*x));
    jac=1.+w*n2*a*a/(m*m*m);
    x=clamp(x-(x*(1.+w/m)-r)/jac,0.,r);
  }
  float air=length(vec2(a,x));
  float c=a/air;
  vec3 ray=vec3(q.x*x/r,a,q.y*x/r)/air;
  float facing=max(0.,dot(-ray,normal));
  if(facing<=0.)return vec3(0.);
  float exposed=1.;
  if(!inside){
    float drop=max(0.,site.y-rimHeight);
    vec2 pass=site.xz-q*(drop/a)*(x/r);
    vec2 gap=westHalf-abs(pass-westCentre);
    float penumbra=max(.002,opalRadius*(drop/a)/(1.+w/m));
    exposed=smoothstep(-penumbra,penumbra,min(gap.x,gap.y));
  }
  float f=w>0.?waterReflectance(c):0.;
  float power=opalRadius*opalRadius*c*facing*exposed*(1.-f)/(n2*(1.+w/m)*jac*air*air);
  return radianceAtPort()*power*exp(-absorption*w*length(vec2(1.,x/m)))*clearPath(air);
}
`;

// A bundle below a slot of ground glass. Three groups share a conduit.
// Keep the radiance integrated over its width constant when it subtends
// less than one pixel. The small side loss is deducted at the output.
export const traveller = `
vec3 strands(vec3 base,vec2 xz,vec3 illumination,float footprint){
  vec2 route=guidePosition(xz);
  float t=route.y,s=route.x;
  if(t<=0.||t>=1.||distance(xz,opalCentre)<.118||entrancePort(xz)>0.)return base;
  float halfWidth=.057;
  float blur=clamp(.5*footprint,.0001,.085);
  float mask=1.-smoothstep(halfWidth-blur,halfWidth+blur,abs(s));
  if(mask<=0.)return base;
  float flange=smoothstep(.046-blur,.046+blur,abs(s));
  vec3 lining=mix(vec3(.032,.034,.036),vec3(.28,.164,.062),flange)*illumination;
  vec3 emitted=radianceAtPort()*outletScatter*exp(guideLoss*(1.-t));
  return mix(base,lining,mask)+fibreFraction(s,blur)*(.103*illumination+emitted);
}
vec3 portMaterial(vec3 light,vec2 q,float footprint){
  float d=distance(opalCentre,q);
  float blur=clamp(.5*footprint,.0001,.085);
  float rim=1.-smoothstep(.125-blur,.125+blur,d);
  float glass=1.-smoothstep(opalRadius-blur,opalRadius+blur,d);
  vec2 tile=fract((q-opalCentre)/vec2(1.04,1.51)+.5);
  float joint=min(min(tile.x,1.-tile.x)*1.04,min(tile.y,1.-tile.y)*1.51);
  float seam=1.-smoothstep(.001-blur,.001+blur,joint);
  // Sintered, slip-cast slabs. The pale raised islands between
  // fines and pores are on the same millimetre scale as the joints.
  float local=strata(floor((q-opalCentre)/vec2(1.04,1.51)+.5)*7.);
  float slip=strata(q*4.+.72*strata(q*3.1));
  float grit=noise(q*128.)+.43*noise(q*39.);
  float pores=.966+.085*local+.064*slip+.09*grit-.195*smoothstep(.35,.68,grit);
  vec3 lining=porcelain*light*(pores-.26*seam*min(1.,.001/blur));
  vec3 bronze=mix(vec3(.25,.136,.04),vec3(.027),smoothstep(.108-blur,.108+blur,d));
  vec3 metal =mix(lining,light*bronze,rim);
  return mix(metal,radianceAtPort()+light*.31,glass);
}
// Through a laminated cover over the buried guide. Both air/glass
// interfaces contribute to the reflection. The transmitted direction
// after a plane-parallel slab is unchanged, with a lateral displacement.
vec3 crossingView(vec3 walk,vec3 site,vec3 v,vec3 reflected,vec3 illumination){
  const vec2 ctr=vec2(${crossing.x},0.);
  const vec2 extent=vec2(${crossing.half},${crossing.halfLength});
  const float glass=${crossing.glass};
  const float eta=${1 / crossing.index};
  vec2 edge=extent-abs(site.xz-ctr);
  float inset=min(edge.x,edge.y);
  float blur=clamp(.5*length(fwidth(site.xz)),.0002,.045);
  if(inset<=-blur||v.y<=0.)return walk;
  vec3 into=refract(-v,vec3(0.,1.,0.),eta);
  vec2 start=site.xz-into.xz*(glass/into.y);
  vec2 times=bankDistances(start-ctr,extent,-v.xz);
  float t=min(times.x,times.y);
  float lengthRay=(waterDepth-glass)/v.y;
  vec2 at=start-min(lengthRay,t)*v.xz;
  float height=max(0.,waterDepth-glass-t*v.y);
  float size=clamp(length(fwidth(at)),.0003,.095);
  vec3 bed=vec3(.095,.086,.073)*(.75+.19*noise(at*175.))*illumination;
  vec3 view=strands(bed,at,illumination*.45,size);
  // Light that escapes the sides of the thin bundle falls on the
  // reveal. Approximate each strand as an infinitely long line.
  if(t<lengthRay){
    float facing=times.x<times.y?1.:0.;
    float width=extent.x;
    float gain=width*height/(2.*pow(width*width+height*height,1.5));
    float loss=outletScatter*.069*exp(guideLoss*(1.-guidePosition(at).y));
    vec3 fill=illumination*(.23+.6*height)+facing*loss*radianceAtPort()*gain;
    view=vec3(.13,.129,.124)*fill*(.94+.23*noise(at*83.+height));
  }
  vec2 f=fresnelComponents(v.y,eta);
  vec3 trans=exp(-vec3(.23,.095,.15)*glass/max(.01,-into.y));
  // Sum the series of round trips separately for the two polarizations.
  vec3 power=vec3(0.),mirror=vec3(0.);
  for(int i=0;i<2;i++){
    vec3 carry=.5*(1.-f[i])*(1.-f[i])*trans/(1.-f[i]*f[i]*trans*trans);
    power+=carry;
    mirror+=.5*f[i]+carry*f[i]*trans;
  }
  vec3 colour=view*power+reflected*mirror;
  float frame=1.-smoothstep(.032-blur,.032+blur,inset);
  vec3 rail=mix(vec3(.275,.16,.057),vec3(.031),smoothstep(.022-blur,.022+blur,inset));
  return mix(walk,mix(colour,illumination*rail,frame),smoothstep(-blur,blur,inset));
}
`;
