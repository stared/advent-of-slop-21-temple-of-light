import * as T from 'three';
import { court, well } from './courtPlan.ts';
import { imageRadius } from './pairs.ts';
import { dry } from './transport.ts';

// Distances are in metres, relative to the centre of the instrument.
// Two shifted objectives focus on the same horizontal receiving plane.
// Each camera drives a single light valve. A pick-off ahead of the
// projection lens also images it onto the small inspection glass.
// A 190 mm effective focal length leaves the shifted field inside
// the barrel. The pupil is 230 mm across (approximately f/0.83).
export const relay = {
  offset: 1.605,
  z: well.branch,
  exit: -0.121,
  pupil: 0.115,
  witness: 1.17,
  inspection: 0.148,
  glass: 1.52,
  focalLength: 0.19,
  reflectance: 0.78,
  pickOff: 0.0024,
  illumination: 0.208,
};
export const pupilCount = 64;
export const pupilSamples = Array.from({ length: pupilCount }, (_, i) => {
  const phi = (i + 0.5) * Math.PI * (3 - Math.sqrt(5));
  const r = relay.pupil * Math.sqrt((i + 0.5) / pupilCount);
  return new T.Vector2(r * Math.cos(phi), r * Math.sin(phi));
});
export function exitPupil(side: number, p = new T.Vector2()) {
  return new T.Vector3(side * relay.offset + p.x, relay.exit, relay.z + p.y);
}
// Horizontal travel at vertical distance y is slope*(a+g/m),
// m²=n²+(n²-1)|slope|². The transverse and radial derivatives
// of that map give the projected area of one angular element.
export function conjugate(source: T.Vector3, at: T.Vector3) {
  const n = relay.glass;
  const g = well.glass;
  const a = at.y - source.y - g;
  const d = new T.Vector2(at.x - source.x, at.z - source.z);
  const r = d.length();
  let t = r / (a + g / n);
  for (let i = 0; i < 5; i++) {
    const m = Math.sqrt(n * n + (n * n - 1) * t * t);
    t -= (t * (a + g / m) - r) / (a + (g * n * n) / m ** 3);
  }
  const m = Math.sqrt(n * n + (n * n - 1) * t * t);
  const slope = d.normalize().multiplyScalar(t);
  const air = new T.Vector3(slope.x, 1, slope.y).normalize();
  const glass = new T.Vector3(slope.x / m, 1, slope.y / m).normalize();
  const lower = source.clone().addScaledVector(air, (-g - source.y) / air.y);
  const upper = lower.clone().addScaledVector(glass, g / glass.y);
  const target = upper.clone().addScaledVector(air, court.height / air.y);
  const area = (a + g / m) * (a + (g * n * n) / m ** 3);
  const c = air.y,
    u = glass.y;
  const rs = ((c - n * u) / (c + n * u)) ** 2;
  const rp = ((n * c - u) / (n * c + u)) ** 2;
  // Direct image through two uncoated faces. Successive round trips
  // are laterally displaced ghosts and are outside the focused image.
  const transmitted = 0.5 * ((1 - rs) ** 2 + (1 - rp) ** 2);
  const film = slope.clone().multiplyScalar(-relay.focalLength);
  return {
    slope,
    film,
    air,
    glass,
    lower,
    upper,
    target,
    area,
    transmitted,
    gain: (transmitted * c ** 4 * Math.exp((-dry * a) / c)) / area,
  };
}

export const relayGeometry = `
const float screenHeight=${court.height};
const float fieldRadius=${imageRadius};
const float paneThickness=${well.glass};
const float paneIndex=${relay.glass},ng2=paneIndex*paneIndex;
const float pupilRadius=${relay.pupil};
const float pupilY=${relay.exit};
const float throwInAir=screenHeight-pupilY-paneThickness;
vec3 pupil(int channel){
  return vec3(channel==0?-${relay.offset}:${relay.offset},pupilY,${relay.z});
}
float slabFactor(float t2){
  return inversesqrt(ng2+(ng2-1.)*t2);
}
vec2 slopeTo(vec3 source,vec3 site){
  vec2 delta=site.xz-source.xz;
  float a=site.y-source.y-paneThickness;
  vec2 q=delta/(a+paneThickness/paneIndex);
  for(int j=0;j<4;j++){
    float s=slabFactor(dot(q,q));
    q-=(q*(a+paneThickness*s)-delta)/(a+paneThickness*ng2*s*s*s);
  }
  return q;
}
vec2 toCeiling(vec3 source,vec2 q){
  return source.xz+q*(throwInAir+paneThickness*slabFactor(dot(q,q)));
}
float glassPower(float c){
  float t=sqrt(1.-(1.-c*c)/ng2);
  vec2 a=vec2(c-paneIndex*t,paneIndex*c-t)/vec2(c+paneIndex*t,paneIndex*c+t);
  vec2 power=1.-a*a;
  return .5*dot(power,power);
}
// Plane irradiance from a Lambertian exit pupil. Use the same slope,
// refraction, Jacobian and air length at the wall and on a garment.
float projectionGain(vec2 q,float a){
  float q2=dot(q,q);
  float c=inversesqrt(1.+q2);
  float s=slabFactor(q2);
  float area=(a+paneThickness*s)*(a+paneThickness*ng2*s*s*s);
  return glassPower(c)*c*c*c*c*exp(-${dry}*a/c)/area;
}
const float intensity=${relay.illumination * (court.height - relay.exit - well.glass + well.glass / relay.glass) ** 2};
const float screenAlbedo=${relay.reflectance};
`;
