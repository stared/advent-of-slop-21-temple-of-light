// Scatter a Gaussian beam into a finite viewing ray. The waist and angular
// spread add in quadrature. A closest-point approximation breaks down when
// the eye is looking almost along the beam, or a shadow ends inside it.
export const pencil = `
float pencil(vec3 ro,vec3 rd,float farClip,vec3 a,vec3 axis,
             vec2 limits,float waist,float slope,float power,bool returning){
  if(power<=0.||limits.y<=limits.x)return 0.;
  // Clip against both end planes, including a possible obstruction.
  vec3 origin=ro-a;
  float u=dot(origin,axis),rate=dot(rd,axis);
  float nearT=0.,farT=farClip;
  if(abs(rate)<.000001){
    if(u<limits.x||u>limits.y)return 0.;
  }else{
    vec2 ends=(limits-u)/rate;
    nearT=max(nearT,min(ends.x,ends.y));
    farT=min(farT,max(ends.x,ends.y));
  }
  if(farT<=nearT)return 0.;
  vec2 axial=u+rate*vec2(nearT,farT);
  // Divide by the linear envelope g = waist + slope*u. The scaled
  // transverse ray is straight and w²/g² is always between 1/2 and 1.
  // This keeps the narrow end resolved even when looking into a port.
  vec2 g=waist+slope*axial;
  vec3 start=(origin+rd*nearT-axis*axial.x)/g.x;
  vec3 end=(origin+rd*farT-axis*axial.y)/g.y;
  vec3 delta=end-start;
  float d2=max(1.e-10,dot(delta,delta));
  float closest=clamp(-dot(start,delta)/d2,0.,1.);
  vec3 offset=start+closest*delta;
  float inside=13.-dot(offset,offset);
  if(inside<=0.)return 0.;
  float span=sqrt(inside/d2);
  float lo=max(0.,closest-span),hi=min(1.,closest+span);
  float sum=0.;
  // dt/df = g(f)² (farT-nearT)/(g0*g1), cancelling the beam dilution.
  // Two-point Gauss quadrature in each of twelve equal subintervals.
  vec2 ratio=waist/g;
  for(int j=0;j<24;j++){
    float s=(float(j/2)+(j%2==0?.2113248654:.7886751346))/12.;
    float f=mix(lo,hi,s);
    vec3 r=start+delta*f;
    float w=mix(ratio.x,ratio.y,f);
    float k=1./(w*w+(1.-w)*(1.-w));
    float t=mix(nearT,farT,f*g.x/mix(g.y,g.x,f));
    float axialDistance=u+rate*t;
    float path=returning?pathLength-axialDistance:axialDistance;
    sum+=k*exp(-k*dot(r,r)-dry*(path+t));
  }
  return power*(.0081/1.77245385)*sum*(hi-lo)*(farT-nearT)/(24.*g.x*g.y);
}
`;
