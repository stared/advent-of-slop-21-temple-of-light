import * as T from 'three';
import { cameraRange } from './contact.ts';
import { entrainment } from './entrainment.ts';
import { Mason } from './vault.ts';
import { ground, court } from './courtPlan.ts';
import { coincidences } from './coincidences.ts';
import { imageRadius, colour, pump } from './pairs.ts';
import { finishes } from './finishes.ts';
import { vertexShader } from './light.ts';
import { extinction } from './transport.ts';

const dark = 0x323336,
  wall = 0x82807b,
  brass = 0xb88550;
const { x, z, bed, height } = court;
const lensY = bed + height;
const limestoneColour = 0xd3cfc5;
const plugRadius = 0.265;
export function structure(material: T.Material) {
  const m = new Mason();
  // One continuous walkable surface. The stone plane at the foot of the
  // cone is lapped flat. Outside the inlay the paving rises to both doors.
  const sides = 256;
  const disk = new T.CircleGeometry(court.inner, sides).rotateX(-Math.PI / 2);
  m.add(disk, x, bed, z, limestoneColour, 2);
  const ramp = new T.RingGeometry(court.inner, 12, sides, 96).rotateX(-Math.PI / 2);
  const pos = ramp.attributes.position!;
  for (let i = 0; i < pos.count; i++) pos.setY(i, ground(x + pos.getX(i), z + pos.getZ(i)));
  ramp.computeVertexNormals();
  m.add(ramp, x, 0, z, 0x928879, 3);
  // Fill only the two square corners outside the radial ramp.
  for (const s of [-1, 1]) {
    const corner = new T.BufferGeometry();
    const points: number[] = [];
    for (let i = 0; i < sides / 4; i++) {
      const a = (i * 2 * Math.PI) / sides,
        b = ((i + 1) * 2 * Math.PI) / sides;
      points.push(
        s * 12,
        0,
        -12,
        s * 12 * Math.sin(a),
        0,
        -12 * Math.cos(a),
        s * 12 * Math.sin(b),
        0,
        -12 * Math.cos(b),
      );
    }
    corner.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    corner.computeVertexNormals();
    m.add(corner, x, 0, z, 0x928879, 3);
  }
  function ring(radius: number, r: number, y: number, colour: number) {
    m.add(new T.TorusGeometry(radius, r, 12, sides).rotateX(Math.PI / 2), x, y, z, colour, 1);
  }
  ring(court.inner - 0.01, 0.016, bed - 0.009, brass);
  // Flush air supply and survey mark at the optical axis.
  ring(court.inner + 0.052, 0.024, bed - 0.014, dark);
  ring(court.inner + 0.092, 0.009, bed + 0.001, brass);
  m.add(new T.CircleGeometry(plugRadius, 96).rotateX(-Math.PI / 2), x, bed + 0.001, z, 0x443425, 1);
  ring(0.263, 0.012, bed, brass);
  ring(0.16, 0.011, bed, brass);
  // The slot opens between two rolled edges. Leave small solid
  // bridges across it so it can be walked over.
  for (let i = 0; i < 144; i++) {
    const a = (2 * Math.PI * i) / 144;
    m.add(
      new T.BoxGeometry(0.016, 0.012, 0.09).translate(0, 0, court.inner + 0.049).rotateY(a),
      x,
      bed + 0.004,
      z,
      brass,
      1,
    );
  }
  const top = 16;
  for (const [a, b] of [
    [20, 21.8],
    [26.2, 29.8],
    [34.2, 44],
  ] as const)
    m.box((a + b) / 2, 2, -8.15, b - a, 4, 0.3, wall);
  m.box(x, 10, -8.15, 24, 12, 0.3, wall);
  for (const side of [-1, 1]) {
    m.box(x + side * 12.15, 8, -2, 0.3, 16, 12, wall);
    for (const door of [24, 32]) {
      m.box(door + side * 2.235, 2, -7.98, 0.07, 4, 0.08, brass, 1);
      m.box(door, 4.07, -8, 4.55, 0.14, 0.12, dark);
    }
  }
  m.add(new T.CylinderGeometry(12, 12, top, sides / 2, 1, true, -Math.PI / 2, Math.PI), x, top / 2, z, wall);
  // A continuous coved foot and recessed joint follow the round wall.
  // Shallow steps high in the shell carry the overhead equipment.
  function lining(radius: number, upper: number, base: number, h: number, c: number, kind = 0) {
    const profile = new T.CylinderGeometry(upper, radius, h, 144, 1, true, -Math.PI / 2, Math.PI);
    m.add(profile, x, base + h / 2, z, c, kind);
  }
  lining(11.76, 11.86, 0, 0.26, dark);
  lining(11.86, 11.86, 0.26, 0.09, brass, 1);
  lining(11.86, 12, 0.35, 0.08, dark);
  lining(12, 11.87, 10.05, 0.07, dark);
  lining(11.87, 11.87, 10.12, 0.34, wall);
  lining(11.87, 12, 10.46, 0.06, dark);
  // The concrete shell closes around the optical axis. Keep the beam
  // clear of the pupil supports at all emission angles.
  m.box(x, top + 0.15, z, 24, 0.3, 24, dark);
  m.add(new T.CylinderGeometry(7.5, 12, 3, 192, 1, true), x, 14.5, z, dark);
  ring(11.97, 0.055, 12.97, dark);
  ring(7.5, 0.04, 15.92, brass);
  for (const [rad, y, h, c] of [
    [2.34, 15.68, 0.64, dark],
    [1.44, 15.04, 0.8, wall],
    [0.85, 14, 1.6, dark],
    [0.68, 13.43, 0.44, brass],
    [0.52, 13.26, 0.19, dark],
  ] as const) {
    m.add(new T.CylinderGeometry(rad, rad, h, 128), x, y, z, c, 1);
  }
  // A baffled diffusing port samples the violet pump inside the
  // instrument. The replay itself leaves through the larger objective.
  m.add(new T.CylinderGeometry(0.137, 0.137, 0.035, 48), x + 0.56, 13.18, z, brass, 1);
  m.add(new T.CircleGeometry(0.084, 48).rotateX(Math.PI / 2), x + 0.56, 13.16, z, 0x15151c, 5);
  m.add(new T.CylinderGeometry(0.104, 0.104, 0.32, 48, 1, true), x + 0.56, 13.0, z, 0x171719, 1);
  m.add(new T.RingGeometry(0.084, 0.106, 48).rotateX(Math.PI / 2), x + 0.56, 12.84, z, brass, 1);
  ring(2.18, 0.065, 15.36, brass);
  ring(2.04, 0.094, 15.4, 0x0c0c10);
  ring(0.33, 0.032, lensY + 0.012, brass);
  m.add(new T.CircleGeometry(0.301, 128).rotateX(Math.PI / 2), x, lensY, z, 0x333139, 4);
  return m.mesh(material);
}

const optics =
  extinction +
  `
uniform sampler2D exposureMap;
uniform highp sampler2DShadow shade;
uniform float aperturePower,returnOpening,hazePhase,alignment;
uniform highp sampler3D hazeCloud;
uniform vec2 offsets[16];
uniform bool hasShadow;
uniform vec3 eye;
uniform int pass;
uniform vec4 bendPlane;
const vec3 centre=vec3(${x}.,${bed},${z}.);
const float H=${height},R=${imageRadius};
const vec3 projector=centre+vec3(0.,H,0.);

vec3 readout(vec2 uv,float mip){
  return textureLod(exposureMap,uv,mip).rgb*aperturePower;
}
float visible(vec2 uv,float y,int i){
  if(!hasShadow||y>3.5)return 1.;
  vec2 tile=vec2(i%4,i/4);
  uv-=offsets[i]*y/(2.*R*(H-y));
  if(any(greaterThan(abs(uv-.5),vec2(.5))))return 1.;
  return texture(shade,vec3((tile+clamp(uv,.00066,.99934))*.25,.97-.24*y-.0008));
}
float pupil(vec2 uv,float y){
  if(!hasShadow)return 1.;
  float sum=0.;
  for(int i=0;i<16;i++)sum+=visible(uv,y,i);
  return sum/16.;
}

vec2 density(vec3 q){
  vec4 states=textureLod(hazeCloud,vec3(q.x/12.+.5,q.y/H,q.z/12.+.5),0.);
  return mix(states.rb,states.ga,hazePhase);
}

// Irradiance at the inlay. The projector exit and mist above a visitor
// can still be bright while the stone underneath is in full shadow.
vec3 onStone(vec2 uv,vec3 site){
  float path=length(vec3(0.,H,0.)-site);
  float c=H/path;
  return .43*readout(uv,0.)*pupil(uv,0.)*c*c*c*exp(-(dry+mist*density(site).y)*path);
}
`;

// Store the reflected field separately from the emitted one. A blocked
// detection cannot appear in the brass or illuminate the high shell.
function stoneReturn(uniforms: Record<string, T.IUniform>) {
  const target = new T.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const image = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `void main(){gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:
        'uniform sampler2D grain;\n' +
        optics +
        finishes +
        `
    void main(){
      vec2 uv=gl_FragCoord.xy/512.;
      vec2 point=(uv-.5)*2.*R;
      Finish surface=limestone(centre.xz+point,vec2(2.36,1.58),.42,0.);
      vec3 albedo=vec3(${new T.Color(limestoneColour).toArray().join(',')})*surface.colour;
      float radius=length(point);
      float edge=smoothstep(${plugRadius}-.011,${plugRadius}+.011,radius)*(1.-smoothstep(R-.011,R+.011,radius));
      gl_FragColor=vec4(albedo*onStone(uv,vec3(point.x,0.,point.y))*edge,1.);
    }`,
    }),
  );
  image.frustumCulled = false;
  const camera = new T.OrthographicCamera();
  function update(renderer: T.WebGLRenderer) {
    renderer.setRenderTarget(target);
    renderer.render(image, camera);
  }
  return { texture: target.texture, update };
}

const beam =
  optics +
  `
// Clip the sightline against the finite cone. Integrate the projected
// image at its perspective coordinate, with the same shadow as the stone.
vec3 volume(vec3 ro,vec3 dir,float limit,inout vec3 surfaceLight){
  vec3 a=ro-centre;
  // The illuminated envelope flares from the edge of the exit pupil.
  float b=(R-.30)/H;
  float top=H-a.y+.30/b;
  float A=dot(dir.xz,dir.xz)-b*b*dir.y*dir.y;
  float B=dot(a.xz,dir.xz)+b*b*top*dir.y;
  float C=dot(a.xz,a.xz)-b*b*top*top;
  float disc=B*B-A*C;
  if(disc<=0.)return vec3(0.);
  float r=sqrt(disc);
  float near=0.,far=limit;
  if(abs(A)<.000001){
    if(B>0.)far=min(far,-C/(2.*B));
    else near=max(near,-C/(2.*B));
  }else if(A>0.){
    near=max(near,(-B-r)/A);far=min(far,(-B+r)/A);
  }else if(dir.y>0.)far=min(far,(-B+r)/A);
  else near=max(near,(-B-r)/A);
  if(dir.y>.00001)far=min(far,(H-a.y)/dir.y);
  if(dir.y<-.00001)near=max(near,(H-a.y)/dir.y);
  if(near>=far)return vec3(0.);
  float stepSize=(far-near)/80.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 sum=vec3(0.);
  float tau=0.;
  for(int i=0;i<80;i++){
    float t=near+(float(i)+jitter)*stepSize;
    vec3 q=a+dir*t;
    float f=max(.01,1.-q.y/H);
    vec2 uv=.5+q.xz/(2.*R*f);
    float footprint=max(.001,stepSize*length(dir.xz+(uv-.5)*2.*b*dir.y)/f);
    // Defocus a cone of rays from the 60 cm pupil to a single site.
    float diameter=.6*(1.-f)/f;
    float mip=clamp(log2(max(footprint*.66,diameter*.74)*768./(2.*R)),1.,9.);
    vec2 fog=density(q);
    float aerosol=fog.x;
    tau+=mist*aerosol*stepSize;
    if(aperturePower==0.)continue;
    // Estimate the fractional pupil covered at the outside of the cone.
    float halfWidth=.3*(1.-f);
    float edge=1.-smoothstep(-halfWidth-.001,halfWidth+.001,length(q.xz)-R*f);
    float light=visible(uv,q.y,i%16)*edge;
    float path=length(q-vec3(0.,H,0.));
    float phase=1.+1.8*pow(max(0.,dot(dir,(vec3(0.,H,0.)-q)/path)),6.);
    float scattered=.0007+.019*aerosol;
    sum+=readout(uv,mip)*light*phase*scattered*exp(-tau-dry*(t+path)-mist*path*fog.y)/(f*f+.009);
  }
  surfaceLight*=exp(-tau);
  return sum*stepSize;
}
`;

// Integrate air once per sightline, up to whichever surface the camera
// actually sees. A ray across the court can end in either corridor.
// The smaller buffer resolves aerial scatter, while the projected
// image on stone and all shadow edges retain full screen resolution.
function volumePass(uniforms: Record<string, T.IUniform>) {
  const film = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const axis = { value: new T.Matrix3() };
  const viewScale = new T.Matrix3();
  const clipping = { value: new T.Vector2() };
  const cameraDepth = { value: null as T.DepthTexture | null };
  const rays = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, axis, clipping, cameraDepth },
      vertexShader: `
    varying vec2 coord;
    void main(){coord=.5*position.xy+.5;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:
        beam +
        cameraRange +
        `
    varying vec2 coord;
    uniform mat3 axis;
    void main(){
      vec3 ray=axis*vec3(2.*coord-1.,-1.);
      float limit=metres(texture2D(cameraDepth,coord).r)*length(ray);
      vec3 transmittance=vec3(1.);
      vec3 scattered=volume(eye,normalize(ray),limit,transmittance);
      gl_FragColor=vec4(scattered,transmittance.r);
    }`,
    }),
  );
  const flat = new T.OrthographicCamera();
  return (renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, frame: T.WebGLRenderTarget) => {
    film.setSize(Math.ceil(frame.width / 2), Math.ceil(frame.height / 2));
    clipping.value.set(camera.near, camera.far);
    cameraDepth.value = frame.depthTexture;
    const lens = camera.projectionMatrix.elements;
    axis.value
      .setFromMatrix4(camera.matrixWorld)
      .multiply(viewScale.set(1 / lens[0]!, 0, 0, 0, 1 / lens[5]!, 0, 0, 0, 1));
    renderer.setRenderTarget(film);
    renderer.render(rays, flat);
    return film.texture;
  };
}

const shader =
  beam +
  finishes +
  `
uniform sampler2D returnMap;
centroid varying vec3 p;
varying vec3 n;
varying vec4 surface;
vec3 aperture(vec3 opening,vec3 normal,float area){
  vec3 d=opening-p;
  return vec3(max(0.,dot(normal,normalize(d)))*area/(dot(d,d)+area));
}
void main(){
  if(pass==1&&p.y<=.001)discard;
  vec3 start=cameraPosition;
  if(pass==6||pass==7)start=mix(start,p,clamp(-dot(bendPlane,vec4(start,1.))/dot(p-start,bendPlane.xyz),0.,1.));
  if(pass==1)start=mix(start,p,-start.y/(p.y-start.y));
  vec3 v=p-centre;
  float radius=length(v.xz);
  vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
  int kind=int(surface.w+.5);
  vec2 st=p.xz;
  if(abs(normal.y)<.6)st=abs(normal.x)>.7?p.zy:p.xy;
  if(p.z>4.&&radius>11.8)st=vec2(12.*atan(v.x,v.z),p.y);
  Finish stone=limestone(st,vec2(2.36,1.58),.42,kind==2||kind==3?0.:1.);
  if(kind==1)stone=bronze(st);
  normal=relief(p,normal,stone.height);
  vec3 albedo=surface.rgb*stone.colour;
  if(kind==3){
    float angle=atan(v.x,v.z);
    float joints=min(abs(fract((radius-5.72)/1.535+.5)-.5)*1.535,abs(fract(angle*7.63944+.5)-.5)*radius*.1309);
    albedo*=.57+.43*smoothstep(.002,.009+fwidth(radius),joints);
  }
  vec3 spill=readout(vec2(.5),10.);
  // Diffuse return from the projected field and the two real passages.
  vec3 light=vec3(.021,.026,.037);
  light+=vec3(.32,.44,.68)*aperture(vec3(32.,2.,-8.3),normal,5.)*1.1;
  light+=vec3(.45,.32,.19)*aperture(vec3(24.,2.,-8.3),normal,4.)*(.12+.68*returnOpening*alignment);
  // Sixteen Lambertian patches from the current image. Integrate
  // both cosines and the projected solid angle of each patch.
  if(v.y>.01&&aperturePower>0.){
    float size=R*.5;
    float area=size*size/3.141593;
    for(int i=0;i<16;i++){
      ivec2 tile=ivec2(i%4,i/4);
      vec2 at=(vec2(tile)-1.5)*size;
      vec3 ray=vec3(at.x,0.,at.y)-v;
      float distance2=dot(ray,ray);
      float angles=max(0.,dot(normal,ray))*v.y/distance2;
      vec3 radiance=texelFetch(returnMap,tile,7).rgb;
      light+=radiance*angles*area/(distance2+area)*clearPath(sqrt(distance2));
    }
  }
  float occ=1.-.53*exp(-3.3*length(p-eye+vec3(0.,1.62,0.)));
  vec3 color=light*albedo*occ;
  if(kind==2){
    vec2 uv=.5+v.xz/(2.*R);
    if(radius<R){
      color+=albedo*onStone(uv,v);
    }
  }
  if(kind==1&&v.y>.01){
    // Reflected image of the projection in brushed metal. Trace down
    // to the actual screen and widen the footprint with roughness.
    vec3 incoming=reflect(normalize(p-cameraPosition),normal);
    if(incoming.y<-.01){
      float t=-v.y/incoming.y;
      vec2 hit=v.xz+t*incoming.xz;
      if(length(hit)<R){
        float mip=clamp(log2(512.*t*stone.roughness*stone.roughness/(2.*R)),1.,9.);
        color+=.64*albedo*textureLod(returnMap,.5+hit/(2.*R),mip).rgb*clearPath(t);
      }
    }
  }
  if(kind==1&&v.y<.03&&radius<.27){
    // The survey plug is brass, recessed in the centre of the stone.
    color+=light*albedo*(.6+1.3*pow(1.-abs(dot(normal,normalize(cameraPosition-p))),4.));
  }
  if(kind==5){
    color+=max(vec3(0.),vec3(${colour(pump).toArray().join(',')}))*aperturePower*7.;
  }
  if(kind==4){
    vec2 aim=(cameraPosition-centre).xz*(H/(projector.y-cameraPosition.y));
    vec2 uv=.5+aim/(2.*R);
    color+=spill*.22;
    if(length(aim)<R)color+=readout(uv,3.)*12.;
  }
  vec3 delta=p-start;
  float dist=length(delta);
  color*=clearPath(dist);
  if(pass!=0){
    vec3 beam=volume(start,normalize(delta),dist,color);
    color+=beam;
  }
  gl_FragColor=vec4(color,1.);
}`;

export function projectionCourt(shared: Record<string, T.IUniform>, person: T.Group) {
  const projection = coincidences(person);
  const air = entrainment();
  const returnOpening = { value: 0 };
  const uniforms = {
    ...shared,
    ...projection.local,
    hazeCloud: { value: air.texture },
    hazePhase: air.alpha,
    returnOpening,
  };
  const field = stoneReturn(uniforms);
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: 'uniform sampler2D grain;\n' + shader,
    uniforms: { ...uniforms, returnMap: { value: field.texture } },
    side: T.DoubleSide,
  });
  const group = structure(material);
  let darkField = false;
  return {
    group,
    material,
    scatter: volumePass(material.uniforms),
    prepare(renderer: T.WebGLRenderer) {
      projection.prepare(renderer);
      // When the projector is parked the screen field stays black.
      // Keep that texture valid in the passages and after a context reset.
      const dark = projection.local.aperturePower.value === 0;
      if (!dark || !darkField) field.update(renderer);
      darkField = dark;
    },
    invalidate() {
      projection.invalidate();
      darkField = false;
    },
    advance(dt: number, x: number, z: number) {
      if ((x > 15 && z > -36) || returnOpening.value > 0) air.update(dt);
      return projection.advance(dt, x, z);
    },
    setOpening(gap: number) {
      returnOpening.value = gap / 2.24;
    },
  };
}
