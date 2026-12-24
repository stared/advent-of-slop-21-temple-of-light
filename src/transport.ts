// Extinction per metre in the dry rooms and the condensation volumes.
export const dry = 0.006,
  mist = 0.056;
// The dry component is common to the sun chamber and the optical
// court. Aerosol scattering is one quarter of dry extinction.
export const dryScattering = 0.0015;
export const phaseFunction = `
float dustPhase(float cosine){
  float g=.72;
  float phase=(1.-g*g)/pow(1.+g*g-2.*g*clamp(cosine,-1.,1.),1.5);
  return .48+.52*phase;
}
`;
export const extinction = `
const float dry=${dry}, mist=${mist};
float clearPath(float metres){return exp(-dry*metres);}
`;

// One diffuse bounce from a finite patch. radius² = area/pi.
// Each receiving point must be on the lit face of the patch.
export const exchange = `
float exchange(vec3 at,vec3 outward,vec3 normal,float radius2){
  vec3 d=at-p;
  float r2=max(.00001,dot(d,d));
  float facing=max(0.,dot(normal,d))*max(0.,dot(-d,outward))/r2;
  return facing*radius2/(radius2+r2)*clearPath(sqrt(r2));
}
`;

// Both sides of the connecting shutter see the same volume. Midpoint
// quadrature in world space, including dry portions outside the vault.
export const galleryAir = `
uniform highp sampler3D highCloud;
uniform float cloudBlend;
float condensed(vec3 q){
  vec3 coord=(q-vec3(16.,0.,-73.))/vec3(40.,22.,57.);
  if(any(lessThan(coord,vec3(0.)))||any(greaterThan(coord,vec3(1.))))return 0.;
  vec2 states=textureLod(highCloud,coord,0.).rg;
  return mix(states.r,states.g,cloudBlend);
}
float galleryPath(vec3 a,vec3 b){
  float wet=0.;
  if(max(a.x,b.x)>16.){
    for(int i=0;i<6;i++)wet+=condensed(mix(a,b,(float(i)+.5)/6.));
  }
  return exp(-distance(a,b)*(dry+mist*wet/6.));
}
`;
