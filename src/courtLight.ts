import * as T from 'three';
import { court, well, tracks } from './courtPlan.ts';
import { belt, normalAt, outerRadius, radiusAt, roof, roofY } from './horizon.ts';
import { imageRadius } from './pairs.ts';
import { extinction } from './transport.ts';
import { gapFromAisle, pavingColour } from './courtFloor.ts';

type Patch = { p: T.Vector3; n: T.Vector3; area: number; colour: T.Color; silver: boolean };
const V = T.Vector3;
const H = court.height;

export function enclosure() {
  const patches: Patch[] = [];
  function patch(p: T.Vector3, n: T.Vector3, area: number, stone: number, silver = false) {
    patches.push({ p, n, area, colour: new T.Color(stone), silver });
  }
  for (let i = 0; i < 12; i++) {
    const x = 2 * i - 11;
    for (let j = 0; j < 12; j++) {
      const z = 2 * j - 11;
      const r = Math.hypot(x, z);
      if (z > 0 && r > 12) continue;
      const stone =
        r < well.radius
          ? 0x777065
          : gapFromAisle(x, z) < 0
            ? pavingColour
            : r > tracks[0]!
              ? 0x777571
              : 0x928e84;
      patch(new V(x, 0, z), new V(0, 1, 0), 4, stone);
    }
    for (let j = 0; j < 5; j++) {
      const y = 2 * j + 1;
      if (y > 4 || Math.min(Math.abs(x), Math.abs(x + 8)) > 2.2)
        patch(new V(x, y, -12), new V(0, 0, 1), 4, 0xb9afa4);
      if (x < 0) for (const side of [-1, 1]) patch(new V(side * 12, y, x), new V(-side, 0, 0), 4, 0xb9afa4);
    }
  }
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 14; j++) {
      const x = 2 * i - 13,
        z = 2 * j - 13;
      const r = Math.hypot(x, z);
      if (z > 0 ? r > outerRadius : x * x > 144 || z < -12) continue;
      const g = r > roof.radius ? roof.grade : 0;
      patch(
        new V(x, roofY(r), z),
        new V((-g * x) / r, -1, (-g * z) / r).normalize(),
        4 * Math.hypot(1, g),
        g > 0 ? roof.colour : 0xe7e6e1,
      );
    }
  for (let i = 0; i < 24; i++) {
    const arc = Math.PI / 24,
      a = (i + 0.5) * arc - Math.PI / 2;
    const sin = Math.sin(a),
      cos = Math.cos(a);
    patch(new V(12 * sin, belt.foot * 0.5, 12 * cos), new V(-sin, 0, -cos), 12 * arc * belt.foot, 0x897e70);
    const top = roofY(outerRadius),
      h = top - belt.top;
    patch(
      new V(outerRadius * sin, top - h * 0.5, outerRadius * cos),
      new V(-sin, 0, -cos),
      outerRadius * arc * h,
      0x323336,
    );
    for (let j = 0; j < 5; j++) {
      const dy = (belt.top - belt.foot) / 5;
      const y = belt.foot + (j + 0.5) * dy;
      const r = radiusAt(y),
        n = normalAt(y, a);
      const area = (arc * r * dy) / Math.hypot(n.x, n.z);
      patch(new V(r * sin, y, r * cos), n, area, 0x2a2928, true);
    }
  }
  return patches;
}

// Each door is a four-patch approximation to the incoming light
// field. The average linear radiances come from cosine-weighted
// hemisphere captures, facing out at the two throats. Re-evaluate
// the warm arm as its shutter and the returning sun change.
export const throats = `
vec3 galleryLight(){return vec3(.0108,.0134,.0138);}
vec3 passageLight(){
  return vec3(.0056,.0078,.0082)+vec3(.0063,.0047,.0028)*returnOpening*alignment;
}
float transfer(vec3 toSource,vec3 n,vec3 outward,float areaOverPi){
  float r2=max(.00001,dot(toSource,toSource));
  float product=max(0.,dot(toSource,n))*max(0.,-dot(toSource,outward));
  return product/r2*areaOverPi/(r2+areaOverPi)*clearPath(sqrt(r2));
}
vec3 apertureLight(vec3 site,vec3 normal){
  vec3 illumination=vec3(0.);
  for(int j=0;j<8;j++){
    vec3 opening=vec3((j<4?0.:-8.)+float(2*(j%2)-1)*1.1,1.+2.*float((j/2)%2),-12.01);
    vec3 ray=opening-site;
    float w=transfer(ray,normal,vec3(0.,0.,1.),4.4/3.141593);
    illumination+=w*throughWell(site,ray)*(j<4?galleryLight():passageLight());
  }
  return illumination;
}
vec3 plateLight(vec3 site,vec3 normal){
  vec3 irradiance=vec3(0.);
  if(site.y<H-.01&&aperturePower>0.){
    float size=R*.5;
    float area=size*size/3.141593;
    for(int i=0;i<16;i++){
      vec2 uv=(vec2(i%4,i/4)+.5)/4.;
      vec2 at=(uv-.5)*2.*R;
      vec3 ray=vec3(at.x,H,at.y)-site;
      float w=transfer(ray,normal,vec3(0.,-1.,0.),area);
      vec3 image=textureLod(exposureMap,uv,8.).rgb*aperturePower;
      irradiance+=image*w*throughWell(site,ray);
    }
  }
  return irradiance;
}
`;
// The ceiling can also return light to the two entrance passages.
// Project each door backwards onto the receiver. The lintel clips
// a strip in z, and each jamb clips x linearly across that strip.
// Integrate the surviving widths before evaluating the cosine terms.
export const spillThroughCourt = `
uniform sampler2D courtImage;
uniform float courtPower;
vec3 fromCourt(vec3 site,vec3 normal){
  const float size=${imageRadius / 2};
  float dz=-8.-site.z;
  if(courtPower==0.||dz<=0.||dz>9.4||site.y>=4.)return vec3(0.);
  float door=site.x>28.?32.:24.;
  if(abs(door-site.x)>2.24)return vec3(0.);
  float verticalLimit=site.z+dz*(${H}-site.y)/(4.-site.y);
  vec2 jamb=(door-site.x+vec2(-2.2,2.2))/max(.0001,dz);
  vec3 light=vec3(0.);
  for(int i=0;i<16;i++){
    vec2 uv=(vec2(i%4,i/4)+.5)/4.;
    vec2 mid=vec2(32.,4.)+2.*(uv-.5)*${imageRadius};
    float hi=mid.y+size*.5;
    float lo=max(verticalLimit,mid.y-size*.5);
    if(hi<=lo)continue;
    float area=0.;
    for(int j=0;j<4;j++){
      float z=mix(lo,hi,(float(j)+.5)*.25);
      vec2 visible=clamp(site.x+(z-site.z)*jamb-mid.x,vec2(-size*.5),vec2(size*.5));
      area+=(visible.y-visible.x)*.25*(hi-lo);
    }
    vec3 ray=vec3(mid.x,${H},mid.y)-site;
    float r2=dot(ray,ray);
    float w=max(0.,dot(normal,ray))*ray.y/(r2*r2);
    light+=textureLod(courtImage,uv,8.).rgb*(area*w*clearPath(sqrt(r2)));
  }
  return light*(courtPower/3.141593);
}
`;
const mesh = enclosure();
const count = mesh.length;
const grid = 13,
  levels = 7;
const positions = `
const int samples=${count};
uniform highp sampler2D patches,previous;
uniform highp sampler2D exposureMap;
uniform float returnOpening,alignment,aperturePower;
const float H=${H},R=${imageRadius};
float throughWell(vec3 p,vec3 ray){return 1.;}
`;

// Sparse images and the continuous ring use the very same wall.
// A backwards gather includes the first specular return before
// the energy mixes into the diffuse field.
const exchange =
  positions +
  extinction +
  throats +
  `
uniform bool incidentOnly;
vec3 returning(vec3 site,vec3 normal,float r2,vec3 d,float d2){
  vec3 ray=reflect(d,normal);
  if(ray.y<=0.)return vec3(0.);
  float t=(H-site.y)/ray.y;
  vec2 hit=site.xz+t*ray.xz;
  if(dot(hit,hit)>R*R)return vec3(0.);
  float cosine=clamp(-dot(d,normal)*inversesqrt(d2),0.,1.);
  vec3 coating=vec3(.96,.977,1.)*(.235+.70*pow(1.-cosine,5.));
  float footprint=sqrt(r2)*(1.+t);
  float lod=clamp(log2(1024.*footprint/R),0.,9.);
  vec3 field=textureLod(exposureMap,.5+hit/(2.*R),lod).rgb;
  return coating*field*(aperturePower*clearPath(t*sqrt(d2)));
}
vec3 gather(vec3 point,vec3 n,float areaOverPi){
  vec3 irradiance=vec3(0.);
  for(int j=0;j<samples;j++){
    vec4 disc=texelFetch(patches,ivec2(j,0),0);
    vec3 d=disc.xyz-point;
    if(dot(d,n)<=0.)continue;
    vec4 wall=texelFetch(patches,ivec2(j,1),0);
    if(dot(d,wall.xyz)>=0.)continue;
    // Use a symmetric finite area correction for patch exchange.
    // The projected receiving and emitting areas must satisfy
    // A_i F_ij = A_j F_ji. A point probe has no receiving patch.
    float w=transfer(d,n,wall.xyz,disc.w);
    if(areaOverPi>0.)w*=(dot(d,d)+disc.w)/(dot(d,d)+.5*(disc.w+areaOverPi));
    vec3 light=texelFetch(previous,ivec2(j,0),0).rgb;
    if(wall.w>0.&&aperturePower>0.)light+=returning(disc.xyz,wall.xyz,disc.w,d,dot(d,d));
    irradiance+=w*light;
  }
  return irradiance;
}
`;
const solve =
  exchange +
  `
void main(){
  int i=int(gl_FragCoord.x);
  vec4 positionArea=texelFetch(patches,ivec2(i,0),0);
  vec3 point=positionArea.xyz;
  vec3 n=texelFetch(patches,ivec2(i,1),0).xyz;
  vec3 rho=texelFetch(patches,ivec2(i,2),0).xyz;
  vec3 light=apertureLight(point, n)+plateLight(point,n);
  if(!incidentOnly)light+=gather(point,n,positionArea.w);
  gl_FragColor=vec4(rho*light,1.);
}
`;
const cache =
  exchange +
  `
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);
  int side=at.x/${grid};
  vec3 n=vec3(0.);
  n[side/2]=side%2==0?1.:-1.;
  vec3 p=vec3(at.x%${grid},at.y/${grid},at.y%${grid})*vec3(2.,H/6.,2.)-vec3(12.,0.,12.);
  // Keep the outer probes inside the curved face and below the soffit.
  float r=length(p.xz);
  if(p.z>0.)p.xz*=min(1.,11.94/r);
  p.y=min(p.y,H-.01-${roof.grade}*max(0.,length(p.xz)-${roof.radius}));
  gl_FragColor=vec4(gather(p,n,0.),1.);
}
`;
export const indirectCourt =
  throats +
  `
uniform highp sampler2D diffuseField;
vec3 indirectLight(vec3 site,vec3 normal){
  vec3 grid=clamp(site*vec3(.5,6./H,.5)+vec3(6.,0.,6.),vec3(0.),vec3(12.,6.,12.));
  vec2 layer0=vec2(0.,floor(grid.y));
  vec2 layer1=vec2(0.,min(6.,layer0.y+1.));
  vec2 uv0=(grid.xz+.5)/${grid}.;
  vec3 power=vec3(0.);
  for(int k=0;k<3;k++){
    float index=float(2*k)+step(normal[k],0.);
    vec2 uv=uv0+vec2(index,0.);
    vec3 a=textureLod(diffuseField,(uv+layer0)/vec2(6.,7.),0.).rgb;
    vec3 b=textureLod(diffuseField,(uv+layer1)/vec2(6.,7.),0.).rgb;
    power+=mix(a,b,fract(grid.y))*normal[k]*normal[k];
  }
  return power;
}
vec3 roomLight(vec3 site,vec3 normal){
  return apertureLight(site,normal)+plateLight(site,normal)+indirectLight(site,normal);
}
`;

export function cavity(shutter: T.IUniform, alignment: T.IUniform, power: T.IUniform, plate: T.IUniform) {
  const values = new Float32Array(count * 12);
  for (const [i, { p, n, colour, area, silver }] of mesh.entries()) {
    values.set([p.x, p.y, p.z, area / Math.PI], i * 4);
    values.set([n.x, n.y, n.z, Number(silver)], (count + i) * 4);
    colour.toArray(values, (count * 2 + i) * 4);
  }
  const patches = new T.DataTexture(values, count, 3, T.RGBAFormat, T.FloatType);
  patches.needsUpdate = true;
  const target = (w: number, h = 1) =>
    new T.WebGLRenderTarget(w, h, { depthBuffer: false, type: T.HalfFloatType });
  const a = target(count),
    b = target(count),
    result = target(6 * grid, levels * grid);
  const uniforms = {
    returnOpening: shutter,
    alignment,
    aperturePower: power,
    exposureMap: plate,
    previous: { value: b.texture },
    incidentOnly: { value: true },
    patches: { value: patches },
  };
  const make = (fragmentShader: string) =>
    new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        fragmentShader,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      }),
    );
  const bounce = make(solve),
    fill = make(cache);
  const camera = new T.OrthographicCamera();
  bounce.frustumCulled = fill.frustumCulled = false;
  let last = -1,
    previous = -1;
  function illuminate(renderer: T.WebGLRenderer, refresh: boolean) {
    const light = shutter.value * alignment.value;
    if (!refresh && light === last && previous === power.value) return;
    previous = power.value;
    last = light;
    uniforms.previous.value = b.texture;
    for (let i = 0; i < 6; i++) {
      const target = i % 2 === 0 ? a : b;
      uniforms.incidentOnly.value = i === 0;
      renderer.setRenderTarget(target);
      renderer.render(bounce, camera);
      uniforms.previous.value = target.texture;
    }
    renderer.setRenderTarget(result);
    renderer.render(fill, camera);
  }
  return { illuminate, texture: result.texture };
}
