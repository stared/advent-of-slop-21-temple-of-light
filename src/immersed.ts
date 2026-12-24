import * as T from 'three';
import { bathX, bathZ, poolLength, poolWidth, frontBathX, frontWidth } from './wake.ts';
import { bounceDirections, waves, bathPaths } from './basin.ts';
import { diffuserLight } from './returnLight.ts';
import { silver } from './cistern.ts';

// Unfold the four wet walls beside the bed. The two sunlit channels
// and the independently filled receiver have different centres and
// extents. A texel always represents the same fraction of a wall,
// including while it is being revealed by the water.
const across = 52,
  along = 156,
  bank = 9;
const width = across + 2 * bank,
  height = along + 2 * bank;
export const patches = `
const vec2 span=vec2(${across}.,${along}.);
const float bank=${bank}.;
const vec2 extent=span+2.*bank;
vec2 middle(int id){
  if(id==2)return vec2(-${frontBathX},${-bathZ});
  return vec2((id==0?-1.:1.)*${bathX},${bathZ});
}
vec2 halfSpan(int id){
  return vec2(id==2?${frontWidth * 0.5}:${poolWidth * 0.5},${poolLength * 0.5});
}
vec2 patchUV(int id,vec3 p,vec3 inward,float height){
  vec2 q=.5*span*(1.+(p.xz-middle(id))/halfSpan(id));
  vec2 dir=-inward.xz;
  vec2 clip=clamp(q,vec2(.5),span-.5);
  float row=clamp((p.y+waterDepth)*bank/max(1.e-7,height),.5,bank-.5);
  vec2 face=step(vec2(.5),abs(dir));
  vec2 uv=mix(clip,step(vec2(.5),dir)*span+dir*row,face);
  return (uv+bank+vec2(float(id)*extent.x,0.))/(extent*vec2(3.,1.));
}
`;
const site =
  patches +
  `
struct Site { int id; vec3 at; vec3 inward; float depth; };
Site receiver(){
  int id=int(floor(gl_FragCoord.x/extent.x));
  vec2 q=gl_FragCoord.xy-vec2(float(id)*extent.x,0.)-.5*extent;
  vec2 side=abs(q)-.5*span;
  float h=id==2?waterHeight:waterDepth+fillLevel;
  if(min(side.x,side.y)>0.)h=0.;
  float t=max(0.,max(side.x,side.y));
  vec2 xz=middle(id)+halfSpan(id)*clamp(2.*q/span,-1.,1.);
  vec3 inward=t==0.?vec3(0.,1.,0.):vec3(-sign(q.x)*step(0.,side.x),0.,-sign(q.y)*step(0.,side.y));
  return Site(id,vec3(xz,h*t/bank-waterDepth).xzy,inward,h);
}
vec3 reflectivity(Site s){
  if(s.inward.y==0.)return vec3(.092,.091,.085);
  if(s.id==2&&distance(s.at.xz,opalCentre)<opalRadius)return vec3(.31);
  if(s.id==0&&entrancePort(s.at.xz)>0.)return vec3(.098,.122,.128)*.89;
  vec2 line=guidePosition(s.at.xz);
  if(line.y>0.&&line.y<1.&&abs(line.x)<.057)return vec3(.114);
  if(s.id==2)return porcelain*.96;
  float rock=s.id==0?1.-silverAt(s.at.xz):1.;
  return vec3(.113,.111,.104)*rock;
}
`;
const supply =
  diffuserLight +
  site +
  `
void main(){
  Site s=receiver();
  vec3 irradiance=vec3(0.);
  if(s.depth>.0001){
    bool floorHit=s.inward.y>0.;
    if(s.id==2){
      irradiance=floorHit?bedResponse(s.at.xz):bankResponse(s.at,s.inward,s.depth);
    }else if(floorHit||s.inward.x>0.){
      if(s.id==0&&(disturbed||silverOpen>0.)){
        vec2 uv=bedUV(floorHit?s.at.xz:vec2(-outerBank-s.at.y-waterDepth,s.at.z));
        if(uv.x>.001&&uv.x<.497&&uv.y>.01&&uv.y<.99)
          irradiance=textureLod(bed,uv,2.4).rgb;
      }else irradiance=stillLight(s.at,floorHit,fillLevel)*sunlightAt(vec3(s.at.x,0.,s.at.z),1.);
      irradiance*=sun*directSun;
    }
  }
  vec3 L=irradiance*reflectivity(s);
  // Side emission from the same fibres as the eye ray. The opal
  // itself is integrated by solid angle above, so only add the line.
  if(s.id!=1&&s.depth>.0001&&s.inward.y>.5&&entrancePort(s.at.xz)==0.&&distance(s.at.xz,opalCentre)>.118){
    vec2 guide=guidePosition(s.at.xz);
    if(guide.y>0.&&guide.y<1.&&abs(guide.x)<.1){
      float fraction=fibreFraction(guide.x,halfSpan(s.id).x/span.x);
      float gain=fraction*outletScatter*exp(guideLoss*(1.-guide.y));
      L+=gain*(s.id==2?vec3(1024.):radianceAtPort());
    }
  }
  gl_FragColor=vec4(L,1.);
}
`;
// Each sample represents an equal fraction of projected solid angle
// within its Fresnel regime. Trace from receiver to the next diffuse
// surface. A ray can meet the wall before it reaches the interface.
// Partially reflected paths carry just their fraction of radiance.
const transport =
  waves +
  bathPaths +
  'uniform float opening;\n' +
  diffuserLight +
  site +
  `
uniform highp sampler2D directions;
uniform highp sampler2D prior;
uniform highp sampler2D emitted;
uniform int samples;
uniform float angle;
uniform bool last;
vec3 gather(Site s,vec3 d){
  vec3 p=s.at,face=vec3(0.);
  vec2 centre=middle(s.id),bounds=halfSpan(s.id);
  float survival=1.,travel=0.;
  for(int leg=0;leg<4;leg++){
    vec2 side=bankDistances(p.xz-centre,bounds,d.xz);
    float t=min(side.x,side.y);
    face=side.x<side.y?vec3(-sign(d.x),0.,0.):vec3(0.,0.,-sign(d.z));
    if(d.y>0.){
      float y=s.depth-waterDepth;
      float dt=(y-p.y)/d.y;
      vec3 n=vec3(0.,1.,0.);
      if(((s.id==0&&disturbed)||(s.id==2&&ripple))&&dt<=t+.06/d.y){
        for(int i=0;i<3;i++){
          vec3 wave=elevation(p.xz+dt*d.xz);
          n=normalize(vec3(wave.x,1.,wave.z));
          dt=(wave.y+y-p.y)/d.y;
        }
      }
      if(dt<t && dt>0.){
        float c=dot(n,d);
        if(c<=0.)return vec3(0.);
        survival*=dot(fresnelComponents(c,1./etaWater),vec2(.5));
        p+=dt*d;
        travel+=dt;
        d=reflect(d,n);
        continue;
      }
    }else if(d.y<0.){
      float dt=-(waterDepth+p.y)/d.y;
      if(dt<t){
        face=vec3(0.,1.,0.);
        t=dt;
      }
    }
    p+=d*t;
    travel+=t;
    if(s.id==0&&face.y>0.&&silverAt(p.xz)>.5){
      d=reflect(d,facet);
      if(d.y<=0.)return vec3(0.);
      survival*=${silver.reflectance};
      continue;
    }
    vec2 uv=patchUV(s.id,p,face,s.depth);
    return textureLod(prior,uv,0.).rgb*survival*exp(-absorption*travel);
  }
  return vec3(0.);
}
void main(){
  Site s=receiver();
  if(s.depth<.0001){gl_FragColor=vec4(0.);return;}
  vec3 sum=vec3(0.);
  float a=sin(angle),b=cos(angle);
  for(int i=0;i<samples;i++){
    vec4 r=texelFetch(directions,ivec2(i,0),0);
    r.xz=mat2(b,a,-a,b)*r.xz;
    vec3 d=r.xyz;
    if(s.inward.x!=0.)d=vec3(s.inward.x*r.y,r.x,r.z);
    if(s.inward.z!=0.)d=vec3(r.x,r.z,s.inward.z*r.y);
    sum+=r.w*gather(s,d);
  }
  // Intermediate maps store outgoing radiance. On the last iteration
  // return just incident irradiance/pi, so the eye ray resolves joints
  // and perforations once on the final receiver.
  if(!last)sum=texelFetch(emitted,ivec2(gl_FragCoord.xy),0).rgb+reflectivity(s)*sum;
  gl_FragColor=vec4(sum,1.);
}
`;
function quadrature(count: number) {
  const values = bounceDirections(count / 2);
  const texture = new T.DataTexture(
    new Float32Array(values.flatMap((s) => s.toArray())),
    count,
    1,
    T.RGBAFormat,
    T.FloatType,
  );
  texture.needsUpdate = true;
  return texture;
}
export function immersed(uniforms: Record<string, T.IUniform>, solarBed: string) {
  const image = () =>
    new T.WebGLRenderTarget(3 * width, height, { type: T.HalfFloatType, depthBuffer: false });
  const direct = image(),
    result = image(),
    ping = [image(), image()];
  const camera = new T.OrthographicCamera();
  const quad = new T.PlaneGeometry(2, 2);
  function stage(fragmentShader: string, bindings: Record<string, T.IUniform>) {
    const material = new T.ShaderMaterial({
      uniforms: bindings,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    });
    const pass = new T.Mesh(quad, material);
    pass.frustumCulled = false;
    return pass;
  }
  const receive = stage(solarBed + supply, uniforms);
  const tables = [quadrature(512), quadrature(128), quadrature(64)];
  const local = {
    prior: { value: direct.texture },
    emitted: { value: direct.texture },
    directions: { value: tables[0]! },
    samples: { value: 0 },
    angle: { value: 0 },
    last: { value: false },
  };
  const pass = stage(transport, { ...uniforms, ...local });
  function solve(renderer: T.WebGLRenderer, start: number, count: number, orders: number) {
    const paint = (target: T.WebGLRenderTarget, mesh: T.Mesh) => {
      target.scissor.set(start * width, 0, count * width, height);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.render(mesh, camera);
    };
    paint(direct, receive);
    local.prior.value = direct.texture;
    for (let i = 0; i < orders; i++) {
      // The final gather sees the strongest, most detailed term.
      // Keep each order's quadrature fixed as the series is extended.
      const distance = orders - 1 - i;
      local.angle.value = distance * 2.399963;
      local.directions.value = tables[Math.min(2, distance)]!;
      local.samples.value = local.directions.value.image.width;
      local.last.value = i === orders - 1;
      const out = local.last.value ? result : ping[i % 2]!;
      paint(out, pass);
      local.prior.value = out.texture;
    }
  }
  return {
    texture: result.texture,
    draw(renderer: T.WebGLRenderer, sun: boolean, port: boolean, east = true) {
      if (sun) solve(renderer, 0, east ? 2 : 1, 4);
      if (port) solve(renderer, 2, 1, 7);
    },
  };
}
