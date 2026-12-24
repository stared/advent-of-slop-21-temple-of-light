import { arcLength, fibre } from './fibre.ts';
import { centre, emitter, focus } from './ellipse.ts';
import { arches, span, launchHeight } from './jet.ts';

// At each receiving bell an immersed pickup accepts a part of the fan.
// The rest is scattered back into the water. Each bundle terminates in
// one collimator in the rocking head. The common sleeve can stop it down,
// but opening the sleeve cannot make light if a jet is broken.
export const pickup = 0.32;
const bendX = centre.x + focus;
const pitch = 0.079;
const lossPerMetre = 0.003;
// The bundle passes beneath both 55 mm trays. Through the centre
// walkway the runs ease together without crossing or kinking.
export const halfWalk = 2.45;
export const glassDepth = 0.071;
const spacing = arches[0]!.z - arches[1]!.z;
export function track(i: number, x: number) {
  const u = Math.max(0, Math.min(1, 0.5 + x / (2 * halfWalk)));
  return centre.z + (4 - i) * (pitch + (spacing - pitch) * u * u * (3 - 2 * u));
}
export const lengths = arches.map((_, i) => {
  const length = span / 2 - halfWalk + arcLength(2 * halfWalk, (4 - i) * (spacing - pitch));
  return (
    launchHeight +
    2 * glassDepth +
    length -
    halfWalk -
    bendX +
    (Math.PI / 2) * (focus + (4 - i) * pitch) +
    emitter.y
  );
});
export function delivered(i: number, flux: number, open: number) {
  return flux * pickup * open * Math.exp(-lossPerMetre * lengths[i]!);
}

// Unroll the straight and circular portions of the duct. The cable
// nearest the south wall becomes the westernmost one at the first focus.
// The run is visible through a narrow channel in the stone. Refract the view
// through the laminated cover before testing the individual strands.
export const duct = `
vec2 alongRun(vec2 q){
  vec2 arm=q-vec2(${bendX},${emitter.z});
  if(arm.x>=0.)return vec2(-arm.x,arm.y-${focus});
  return vec2(${focus}*atan(-arm.x,arm.y),length(arm)-${focus});
}
// In the fan, distance is measured perpendicular to each strand.
// In the parallel section the same expression reduces to abs(y-y_i).
vec3 strandAt(vec2 q){
  float t=clamp(.5+q.x/${2 * halfWalk},0.,1.);
  float stepZ=${pitch}+${spacing - pitch}*t*t*(3.-2.*t);
  float i=clamp(floor(4.5-q.y/stepZ),0.,8.);
  float slope=(4.-i)*${(3 * (spacing - pitch)) / halfWalk}*t*(1.-t);
  float distance=abs(q.y-(4.-i)*stepZ)*inversesqrt(1.+slope*slope);
  return vec3(i,distance,stepZ);
}
${fibre}
vec3 glassBed(vec3 q,vec3 ray,float depth,vec3 stone){
  vec2 beneath=q.xz+ray.xz*(depth/max(.01,-ray.y));
  vec2 dx=dFdx(beneath),dy=dFdy(beneath);
  if(q.x>${span / 2}||q.x< -28.5||q.z> -53.7||q.z< -64.8)return stone;
  vec2 run=alongRun(q.xz);
  vec3 track=strandAt(vec2(q.x,run.y));
  float edge=max(run.x-11.78,max(track.y-.087,abs(run.y)-4.*track.z-.084));
  if(edge>0.)return stone;
  float seam=.009-abs(fract((run.x+.41)/2.16)-.5)*2.16;
  if(seam>0.)return stone*.4;
  if(edge>-.014)return stone*vec3(2.6,1.65,.72);
  vec2 uv=alongRun(beneath);
  vec2 coreAt=strandAt(vec2(beneath.x,uv.y)).xy;
  float r=coreAt.y;
  float t=clamp(.5+beneath.x/${2 * halfWalk},0.,1.);
  float slope=(4.-coreAt.x)*${(3 * (spacing - pitch)) / halfWalk}*t*(1.-t);
  vec2 normal=normalize(beneath.x<${bendX}?beneath-vec2(${bendX},${emitter.z}):vec2(-slope,1.));
  float sx=dot(dx,normal),sy=dot(dy,normal);
  float variance=(sx*sx+sy*sy)/12.;
  float core=(.047*strandLight(r,variance,.000036)+.016*strandLight(r,variance,.00043))/max(.7,-ray.y);
  vec2 axis=vec2(-normal.y,normal.x);
  float extent=abs(dot(dx,axis))+abs(dot(dy,axis));
  float clip=mix(1.-smoothstep(.012,.027,abs(fract(uv.x/.73)-.5)*.73),.054,smoothstep(.02,.17,extent));
  vec3 casing=stone*(.22+.83*(1.-smoothstep(.017,.03,r)));
  // Same cable loss here as at the collimator. In the bend use
  // the radius of this particular strand, not that of the centreline.
  float lateral=4.-coreAt.x;
  float fan=arcLength(${2 * halfWalk},lateral*${spacing - pitch},t);
  float straight=max(0.,beneath.x-${halfWalk});
  float after=max(0.,-${halfWalk}-max(beneath.x,${bendX}));
  float arc=max(0.,uv.x)*(1.+lateral*${pitch / focus});
  float travel=${launchHeight + glassDepth + span / 2 - halfWalk}+fan-straight+after+arc;
  vec3 light=sodium*jetState[int(coreAt.x)].w*core*exp(-${lossPerMetre}*travel);
  vec3 cable=mix(casing+light,stone*vec3(2.3,1.5,.67),clip);
  return mix(stone*.12,cable,smoothstep(.014,.032,-edge));
}
vec3 underGlass(vec3 q,vec3 view,vec3 stone){
  return glassBed(q,refract(-view,vec3(0.,1.,0.),1./1.52),${glassDepth},stone);
}
`;
