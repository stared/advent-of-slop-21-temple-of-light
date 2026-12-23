import { sheet, head, speed, gravity } from './scan.ts';
export const rainColumn = `
uniform float flow;
const float dropHeight=${head};
const float g=${gravity};
const float initialSpeed=${speed};
float hash(vec2 p){return texture2D(grain,p/512.).r;}
float flight(float y){
  return (sqrt(initialSpeed*initialSpeed+2.*g*max(dropHeight-y,0.))-initialSpeed)/g;
}
// A travelling envelope at the header modulates the number of drops.
// The time of release is the same at every point on a ballistic trajectory.
float flux(float x,float birth){
  float gap=smoothstep(.72,.99,cos(.73*birth)*cos(1.37*birth+.5));
  float slant=x+.25*sin(x*.93+1.3*birth);
  float veil=smoothstep(-.4,.74,cos(1.73*slant+1.54*birth)+.28*sin(5.*slant-birth));
  return smoothstep(.0,1.3,birth)*(1.-gap*.88*veil)*(.84+.16*veil);
}
float sheetOffset(float x,float age,float birth){
  return age*(.072*sin(4.85*x+3.1*birth)+.042*sin(10.2*x-5.3*birth)+.12*sin(.74*x+1.45*birth));
}
float drift(float x,float age,float birth){
  float spread=.17*sign(x)*smoothstep(3.,5.4,abs(x));
  return age*(.082*sin(2.4*x+2.7*birth)+.108*cos(2.18*birth+.8*x)+spread);
}
float thickness(vec2 at){
  if(at.y<0.||at.y>dropHeight)return 0.;
  float age=flight(at.y),birth=flow-age;
  float jet=hash(vec2(at.x*10.,birth*4.));
  float broken=hash(vec2(at.x*73.,birth*21.));
  float rim=1.-smoothstep(5.15,5.66,abs(at.x-drift(at.x,age,birth)));
  return rim*flux(at.x,birth)*(.62+.52*jet+.43*broken)*(3.85/(initialSpeed+age*g));
}
// Follow a ray from its intersection with the nominal vertical plane
// to the displaced sheet. Use the same release phase as the mesh.
vec3 onSheet(vec3 point,vec3 dir){
  vec3 q=point;
  for(int j=0;j<3;j++){
    float age=flight(q.y);
    q=point+dir*(sheetOffset(q.x,age,flow-age)/dir.z);
  }
  return q;
}
const float sheetZ=${sheet.z}.;
float sheetPass(vec2 at,float cosine){
  return exp(-3.5*thickness(at)/max(.08,abs(cosine)));
}
`;
