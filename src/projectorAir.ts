import * as T from 'three';
import { dryScattering, phaseFunction } from './transport.ts';
import { relayGeometry, pupilSamples, relay } from './relayOptics.ts';

// A pair of frusta registered to the two light valves. Store the
// irradiance perpendicular to propagation times the squared half-width.
// In those coordinates both the pattern and the stored flux are smooth
// in depth, including just above the glass. Log spacing resolves the
// rapid growth of the field next to the pupil.
const size = 96,
  layers = 48,
  columns = 8;
const rows = layers / columns;
const coordinates = `
const float depthCount=${layers}.;
const float cell=${size}.;
const vec2 stack=vec2(${columns}.,${2 * rows}.);
const float footHeight=-pupilY-paneThickness+paneThickness/paneIndex;
const float fullHeight=screenHeight+footHeight;
// Padding includes the difference between the paraxial footprint
// and the marginal ray after two refractions through the pane.
const float spread0=pupilRadius+.007;
const float spread1=fieldRadius+.007;
const float slope=(spread1-spread0)/fullHeight;
const float baseRadius=spread0+footHeight*slope;
const float stepDepth=log(spread1/baseRadius)/(depthCount-1.);
float widthAt(float y){return baseRadius+slope*y;}
vec2 axisAt(int channel,float y){
  return pupil(channel).xz*((screenHeight-y)/fullHeight);
}
`;
// The volume is filtered over a wider solid angle than the focused
// image. Reuse the nearest depth sample for each equal-area pencil.
const pencils = Array.from({ length: 24 }, (_, i) => {
  const a = (i + 0.5) * Math.PI * (3 - Math.sqrt(5));
  const r = Math.sqrt((i + 0.5) / 24) * relay.pupil;
  const p = new T.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  return pupilSamples.reduce(
    (best, d, j) => (d.distanceToSquared(p) < pupilSamples[best]!.distanceToSquared(p) ? j : best),
    0,
  );
});
const scatterMap =
  coordinates +
  `
const int pencilCount=${pencils.length};
const int indices[pencilCount]=int[pencilCount](${pencils.join(',')});
void main(){
  vec2 tile=floor(gl_FragCoord.xy/cell);
  int ch=int(tile.y)/${rows};
  float level=tile.x+mod(tile.y,${rows}.)*stack.x;
  vec2 pos=2.*(gl_FragCoord.xy/cell-tile)-1.;
  gl_FragColor=vec4(0.);
  if(dot(pos,pos)>1.03||(ch==1&&!bothOpen))return;
  float radius=baseRadius*exp(level*stepDepth);
  float y=(radius-baseRadius)/slope;
  vec3 site=vec3(axisAt(ch,y)+pos*radius,y).xzy;
  float a=y-pupilY-paneThickness;
  vec3 field=vec3(0.);
  // Each pencil covers a small patch of the emitting objective.
  // Its footprint on the image widens towards the floor, then the
  // angular extent of a grid cell sets the lower filter limit.
  float magnification=fullHeight/(footHeight+y);
  float blur=pupilRadius*(magnification-1.)*inversesqrt(float(pencilCount));
  float footprint=radius*magnification/cell;
  float lod=log2(max(footprint,blur)*1024./fieldRadius);
  for(int j=0;j<pencilCount;j++){
    int i=indices[j];
    vec3 source=aperturePoint(ch,i);
    vec2 d=site.xz-source.xz;
    float reach=.66*(a+paneThickness/paneIndex);
    if(dot(d,d)>reach*reach)continue;
    vec2 q=slopeTo(source,site);
    vec2 uv=.5+toCeiling(source,q)/(2.*fieldRadius);
    if(dot(uv-.5,uv-.5)>.25)continue;
    float incident=projectionGain(q,a)*sqrt(1.+dot(q,q));
    float visibility=clearLens(ch,i,uv,y);
    field+=incident*visibility*slide(ch,uv,lod);
  }
  gl_FragColor=vec4(field*(intensity*radius*radius/float(pencilCount)),1.);
}
`;
export function airVolume(lamps: string, uniforms: Record<string, T.IUniform>) {
  const grid = new T.WebGLRenderTarget(size * columns, size * rows * 2, {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const shader = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: lamps + scatterMap,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  mesh.frustumCulled = false;
  const camera = new T.OrthographicCamera();
  return {
    texture: grid.texture,
    update(renderer: T.WebGLRenderer) {
      renderer.setRenderTarget(grid);
      renderer.render(mesh, camera);
    },
  };
}

export const inAir =
  coordinates +
  phaseFunction +
  `
uniform highp sampler2D projectionField;
vec2 layer(int channel,float level){
  return vec2(mod(level,stack.x),floor(level/stack.x)+float(channel)*${rows}.);
}
vec3 fogSection(int channel,vec2 coordinate,float width){
  vec2 uv=clamp(.5+.5*coordinate,vec2(.5/cell),vec2(1.-.5/cell));
  float z=clamp(log(width/baseRadius)/stepDepth,0.,depthCount-1.);
  float a=min(depthCount-2.,floor(z));
  return mix(textureLod(projectionField,(layer(channel,a)+uv)/stack,0.).rgb,
             textureLod(projectionField,(layer(channel,a+1.)+uv)/stack,0.).rgb,z-a);
}
void inBounds(float value,float change,inout vec2 range){
  float t=-value/(abs(change)<1.e-9?1.e-9:change);
  if(change>=0.)range.x=max(range.x,t);
  else range.y=min(range.y,t);
}
// Clip the actual eye segment to the four sloping sides and two
// horizontal faces, then integrate uniformly in reciprocal width.
// The quadrature Jacobian cancels the 1/width² in the field.
vec3 coneAir(int channel,vec3 start,vec3 end){
  vec3 direction=end-start;
  float len=length(direction);
  vec2 range=vec2(0.,1.);
  inBounds(start.y,direction.y,range);
  inBounds(screenHeight-start.y,-direction.y,range);
  vec2 local=start.xz-axisAt(channel,start.y);
  vec2 change=direction.xz+pupil(channel).xz/fullHeight*direction.y;
  for(int i=0;i<2;i++){
    inBounds(widthAt(start.y)+local[i],direction.y*slope+change[i],range);
    inBounds(widthAt(start.y)-local[i],direction.y*slope-change[i],range);
  }
  if(range.x>=range.y||len<.00001)return vec3(0.);
  float nearWidth=widthAt(start.y+direction.y*range.x);
  float farWidth=widthAt(start.y+direction.y*range.y);
  vec3 sum=vec3(0.);
  const int count=32;
  for(int i=0;i<count;i++){
    float u=(float(i)+.5)/float(count);
    float t=mix(range.x,range.y,u*nearWidth/mix(farWidth,nearWidth,u));
    float width=widthAt(start.y+t*direction.y);
    vec2 at=(local+t*change)/width;
    vec3 incident=fogSection(channel,at,width);
    vec3 axis=normalize(vec3(at*fieldRadius-pupil(channel).xz,fullHeight).xzy);
    float phase=dustPhase(-dot(axis,direction)/len);
    sum+=incident*(phase*clearPath(t*len));
  }
  float chord=(range.y-range.x)*len;
  return sum*(${dryScattering * 0.25}*chord/(nearWidth*farWidth*float(count)));
}
vec3 replayAir(vec3 start,vec3 end){
  if(aperturePower==0.)return vec3(0.);
  vec3 value=coneAir(0,start,end);
  if(bothOpen)value+=coneAir(1,start,end);
  return value*aperturePower;
}
`;
// Below the pane, the illuminated air is thinner than a pupil
// diameter. Integrate over the light valve instead of sampling a few
// near-singular pencils. For each direction intersect the exact eye
// segment with its displaced circular pupil. The angular quadrature
// averages complete texel blocks, including the empty parts of a shot.
export const nearAir = `
vec3 belowPane(vec3 a,vec3 b,int ch){
  if(aperturePower==0.||(ch==1&&!bothOpen))return vec3(0.);
  vec3 axis=pupil(ch);
  if(a.y<=axis.y||b.y>=-paneThickness||a.y-b.y<.00001)return vec3(0.);
  vec3 end=mix(a,b,min(1.,(a.y-axis.y)/(a.y-b.y)));
  vec3 d=end-a;
  float len=length(d);
  if(len<.00001||distance(axis.xz,a.xz)>pupilRadius+len+.06)return vec3(0.);
  vec3 sum=vec3(0.);
  const int count=8;
  const float width=fieldRadius*2./float(count);
  for(int i=0;i<count*count;i++){
    vec2 uv=(vec2(i%count,i/count)+.5)/float(count);
    vec3 record=ch==0?textureLod(visibleImage,uv,7.).rgb:textureLod(partnerImage,uv,7.).rgb;
    if(max(record.r,max(record.g,record.b))<=0.)continue;
    vec2 q=slopeTo(axis,vec3((uv-.5)*2.*fieldRadius,screenHeight).xzy);
    vec2 e=a.xz-axis.xz-q*(a.y-axis.y);
    vec2 f=d.xz-q*d.y;
    float speed2=max(dot(f,f),1.e-14);
    float t=-dot(e,f)/speed2;
    vec2 gap=e+t*f;
    float radius2=pupilRadius*pupilRadius-dot(gap,gap);
    if(radius2<=0.)continue;
    float halfTime=sqrt(radius2/speed2);
    float chord=len*max(0.,min(1.,t+halfTime)-max(0.,t-halfTime));
    float c=inversesqrt(1.+dot(q,q));
    float s=slabFactor(dot(q,q));
    float area=(throwInAir+paneThickness*s)*(throwInAir+paneThickness*ng2*s*s*s);
    float phase=dustPhase(-dot(vec3(q,1.).xzy,d)*c/len);
    sum+=record*(chord*phase*c*c*c/area);
  }
  return sum*intensity*aperturePower*(${(dryScattering * 0.25) / Math.PI}*width*width/(pupilRadius*pupilRadius));
}
`;
export const glassAir =
  relayGeometry +
  `
uniform float aperturePower;
uniform bool bothOpen;
` +
  inAir;
