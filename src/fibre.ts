// Bundle turns follow x(t)=x0+dx*t²(3-2t) at a constant longitudinal
// pitch. Four-point Gauss–Legendre integration of the arc length
// between the current point and the end of the fan.
const nodes = [0.0694318442, 0.3300094782, 0.6699905218, 0.9305681558];
const weights = [0.1739274226, 0.3260725774, 0.3260725774, 0.1739274226];
export function arcLength(span: number, dx: number, t = 0) {
  let sum = 0;
  for (const [i, s] of nodes.entries()) {
    const u = t + (1 - t) * s;
    sum += weights[i]! * Math.hypot(span, 6 * dx * u * (1 - u));
  }
  return (1 - t) * sum;
}

// Average the luminous core over a pixel footprint, matching the
// variance of the pixel and preserving the integral across the cable.
export const fibre = `
float arcLength(float span,float dx,float t){
  vec4 u=t+(1.-t)*vec4(${nodes.join(',')});
  vec4 a=6.*dx*u*(1.-u);
  return (1.-t)*dot(vec4(${weights.join(',')}),sqrt(span*span+a*a));
}
float strandLight(float r,float variance,float width2){
  float w=width2+2.*variance;
  return sqrt(width2/w)*exp(-r*r/w);
}
`;
