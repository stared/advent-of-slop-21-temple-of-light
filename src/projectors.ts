import * as T from 'three';
import { court } from './courtPlan.ts';
import { imageRadius } from './pairs.ts';
import { airVolume } from './projectorAir.ts';
import { instancedVisitor } from './sun.ts';
import { relay, pupilSamples, pupilCount, relayGeometry } from './relayOptics.ts';

const side = 256,
  columns = 16,
  rows = (2 * pupilCount) / columns;
const layout = `
const vec2 tiles=vec2(${columns}.,${rows}.);
// The outer band keeps even coarse footprint samples within
// their own tile while allowing off-disc occluders to contribute.
const float crop=.75;
const int apertureSamples=${pupilCount};
uniform vec2 stops[${pupilCount}];
vec2 slot(int i){return vec2(i%${columns},i/${columns});}
vec3 aperturePoint(int channel,int i){
  return pupil(channel)+vec3(stops[i],0.).xzy;
}
`;
// Each small depth projection is a view through one part of one
// objective. Project vertices through the two refracting faces and
// continue the resulting air path up to the receiving plane. A foot
// next to a lens may cover many neighbouring tiles in clip space,
// so reject fragments outside that instance's own image.
const cast =
  relayGeometry +
  layout +
  `
flat varying int tileNumber;
varying float height;
void main(){
  int i=gl_InstanceID;
  int channel=i/apertureSamples;
  tileNumber=i;
  vec3 source=aperturePoint(channel,i%apertureSamples);
  vec3 site=(modelMatrix*vec4(position,1.)).xyz-vec3(${court.x}.,0.,${court.z}.);
  height=site.y;
  vec2 q=slopeTo(source,site);
  vec2 at=toCeiling(source,q);
  float w=site.y-source.y-paneThickness+paneThickness*slabFactor(dot(q,q));
  vec2 screen=(slot(i)+.5+.5*crop*at/fieldRadius)/tiles;
  gl_Position=vec4((2.*screen-1.)*w,0.,w);
}`;
const retain =
  layout +
  `
flat varying int tileNumber;
varying float height;
void main(){
  vec2 tile=floor(gl_FragCoord.xy/${side}.);
  if(any(notEqual(tile,slot(tileNumber))))discard;
  gl_FragDepth=clamp((height+.01)/2.12,0.,1.);
  gl_FragColor=vec4(1.,gl_FragDepth,0.,1.);
}`;

// Both emitters are visible-light devices. A long exposure and the
// dense shots use only the colour record. In a sparse shot, the other
// objective replays the second detector's gate in neutral light.
export const lamps =
  relayGeometry +
  layout +
  `
uniform highp sampler2D visibleImage,partnerImage;
uniform highp sampler2DShadow projectorDepth;
uniform highp sampler2D coverage;
uniform bool bothOpen,interrupt;
uniform float aperturePower;
vec3 slide(int channel,vec2 uv,float lod){
  if(dot(uv-.5,uv-.5)>.25)return vec3(0.);
  if(channel==0)return textureLod(visibleImage,uv,lod).rgb;
  if(!bothOpen)return vec3(0.);
  return textureLod(partnerImage,uv,lod).rgb;
}
float clearLens(int channel,int i,vec2 uv,float height){
  if(!interrupt)return 1.;
  vec2 offset=slot(i+channel*apertureSamples);
  vec2 address=.5+crop*(uv-.5)+offset;
  float limit=min(.999,(height+.01-.003)/2.12);
  return texture(projectorDepth,vec3(address/tiles,limit));
}
`;
const transfer =
  lamps +
  `
varying vec2 coord;
// A cell represents a finite patch of pupil. Transport that patch
// through the blocking surface to the ceiling. At a foot it covers
// a much wider angle than at a shoulder. Filter only visibility:
// the two objectives remain in focus at the receiving plane.
float uncovered(int ch,int index,vec2 uv){
  if(!interrupt)return 1.;
  vec2 address=(slot(index+ch*apertureSamples)+.5+crop*(uv-.5))/tiles;
  vec2 mean=textureLod(coverage,address,3.).rg;
  float height=mean.r>0.?2.12*mean.g/mean.r-.01:1.;
  float footprint=pupilRadius*inversesqrt(float(apertureSamples));
  float ratio=(screenHeight-height)/max(.10,height-pupilY-paneThickness+paneThickness/paneIndex);
  float pixels=footprint*ratio*(crop*${side}./(2.*fieldRadius));
  float lod=clamp(log2(1.13*pixels),0.,5.);
  return 1.-textureLod(coverage,address,lod).r;
}
void main(){
  vec2 site=2.*(coord-.5)*fieldRadius;
  vec2 flux=vec2(0.);
  for(int channel=0;channel<2;channel++){
    if(channel==1&&!bothOpen)continue;
    float incident=0.;
    for(int i=0;i<apertureSamples;i++){
      vec3 source=aperturePoint(channel,i);
      vec2 q=slopeTo(source,vec3(site,screenHeight).xzy);
      float open=uncovered(channel,i,coord);
      incident+=open*projectionGain(q,throwInAir);
    }
    flux[channel]=incident/float(apertureSamples);
  }
  gl_FragColor=vec4(intensity*flux,0.,1.);
}`;

// The irradiance change due to the soft shadow varies much more
// slowly across the ceiling than the sharpest projected spot.
const receive =
  lamps +
  `
varying vec2 coord;
uniform highp sampler2D gains;
void main(){
  vec2 irradiance=textureLod(gains,coord,0.).rg;
  vec3 flux=slide(0,coord,0.)*irradiance.x+slide(1,coord,0.)*irradiance.y;
  // Diffuse reflected radiance in the room's units. The temporal
  // envelope is applied after this pass, including on blurred mips.
  gl_FragColor=vec4(screenAlbedo*flux,1.);
}`;

// Height at which each real visitor vertex can possibly fall in
// either projection. A conservative radius includes the stance and
// the full pupil. Keep unchanged skies cached across stationary shots.
export const castingRange =
  Math.hypot(relay.offset, relay.z) +
  relay.pupil +
  1.05 +
  ((imageRadius + 2) * (2.1 - relay.exit)) / (court.height - relay.exit);
export function projection(person: T.Group, signals: Record<string, T.IUniform>) {
  const depth = new T.DepthTexture(side * columns, side * rows);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const atlas = new T.WebGLRenderTarget(side * columns, side * rows, {
    depthTexture: depth,
    format: T.RGFormat,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const stops = { value: pupilSamples };
  const guard = new T.ShaderMaterial({
    uniforms: { stops },
    side: T.DoubleSide,
    vertexShader: cast,
    fragmentShader: relayGeometry + retain,
  });
  const occlude = instancedVisitor(person, guard, 2 * pupilCount, atlas);
  const surface = new T.WebGLRenderTarget(1024, 1024, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const gains = new T.WebGLRenderTarget(320, 320, {
    format: T.RGFormat,
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const uniforms = {
    ...signals,
    stops,
    coverage: { value: atlas.texture },
    projectorDepth: { value: depth },
    interrupt: { value: false },
    exposureMap: { value: surface.texture },
  };
  const transmission = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      fragmentShader: transfer,
      vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    }),
  );
  transmission.frustumCulled = false;
  const screen = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, gains: { value: gains.texture } },
      depthTest: false,
      depthWrite: false,
      fragmentShader: receive,
      vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    }),
  );
  screen.frustumCulled = false;
  const cam = new T.OrthographicCamera();
  const volume = airVolume(lamps, uniforms);
  let first = true;
  const previous = person.children.map(() => new T.Matrix4());
  function draw(renderer: T.WebGLRenderer, newFrame: boolean) {
    const crossing = Math.hypot(person.position.x - court.x, person.position.z - court.z) < castingRange;
    let moved = false;
    if (crossing) {
      person.updateMatrixWorld(true);
      for (const [i, p] of person.children.entries()) {
        if (!previous[i]!.equals(p.matrixWorld)) moved = true;
        previous[i]!.copy(p.matrixWorld);
      }
    }
    const change = uniforms.interrupt.value !== crossing;
    uniforms.interrupt.value = crossing;
    if (!first && !moved && !newFrame && !change) return false;
    if (first || (crossing && (moved || change))) occlude(renderer);
    renderer.setRenderTarget(gains);
    renderer.render(transmission, cam);
    renderer.setRenderTarget(surface);
    renderer.render(screen, cam);
    volume.update(renderer);
    first = false;
    return true;
  }
  return {
    uniforms: { ...uniforms, projectionField: { value: volume.texture } },
    draw,
    invalidate() {
      first = true;
    },
  };
}
