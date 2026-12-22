// Estimate how much of the surrounding hemisphere is hidden in the last
// metre around a surface. Camera depth only contains the opaque geometry.
// The upsample below rejects taps on the far side of a silhouette.
export const cameraRange = `
uniform sampler2D cameraDepth;
uniform vec2 clipping;
float metres(float z){
  return clipping.x*clipping.y/(clipping.y-z*(clipping.y-clipping.x));
}
`;
export const horizons =
  cameraRange +
  `
varying vec2 coord;
uniform vec2 tangentOfHalfView;
vec3 positionAt(vec2 uv,vec2 dimensions){
  vec2 snapped=(floor(uv*dimensions)+.5)/dimensions;
  float z=metres(texture2D(cameraDepth,snapped).r);
  return vec3((snapped*2.-1.)*tangentOfHalfView,-1.)*z;
}
vec3 derivative(vec3 left,vec3 centre,vec3 right){
  return abs(left.z-centre.z)<abs(right.z-centre.z)?centre-left:right-centre;
}
void main(){
  vec2 dimensions=vec2(textureSize(cameraDepth,0));
  vec2 inc=1./dimensions;
  vec2 snapped=(floor(coord*dimensions)+.5)/dimensions;
  vec3 p=positionAt(snapped,dimensions);
  vec3 a=derivative(positionAt(snapped-vec2(inc.x,0.),dimensions),p,positionAt(snapped+vec2(inc.x,0.),dimensions));
  vec3 b=derivative(positionAt(snapped-vec2(0.,inc.y),dimensions),p,positionAt(snapped+vec2(0.,inc.y),dimensions));
  vec3 n=normalize(cross(a,b));
  vec2 radius=min(vec2(.29),1.24/(-2.*p.z*tangentOfHalfView));
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float angle=1.04719755*jitter;
  vec2 dir=vec2(cos(angle),sin(angle));
  float blocked=0.;
  for(int axis=0;axis<6;axis++){
    float horizon=0.;
    for(int j=0;j<4;j++){
      float stepLength=(float(j)+.57+.32*jitter)*.255;
      vec2 uv=snapped+dir*(inc*1.52+radius*stepLength*stepLength);
      if(any(greaterThan(abs(uv-.5),vec2(.5))))continue;
      vec3 r=positionAt(uv,dimensions)-p;
      float rr=dot(r,r);
      float elevation=dot(r,n)*inversesqrt(max(.0000001,rr));
      horizon=max(horizon,(elevation-.056)*max(0.,1.-rr*.68));
    }
    blocked+=horizon;
    dir=mat2(.5,.8660254,-.8660254,.5)*dir;
  }
  gl_FragColor=vec4(clamp(blocked/6.,0.,.78),-p.z,0.,1.);
}`;

export const contact =
  cameraRange +
  `
uniform sampler2D surroundings;
float ambientOcclusion(vec2 uv){
  float z=metres(texture2D(cameraDepth,uv).r);
  vec2 size=vec2(textureSize(surroundings,0));
  vec2 centre=uv*size;
  float total=0.,weight=0.;
  for(int j=-1;j<=1;j++){
    for(int i=-1;i<=1;i++){
      vec2 pos=floor(centre)+vec2(i,j)+.5;
      vec2 sampleAt=texture2D(surroundings,pos/size).rg;
      vec2 d=pos-centre;
      float dz=(sampleAt.y-z)/(.015+z*.007);
      float w=max(0.,1.-dot(d,d)*.32)/(1.+dz*dz);
      total+=w*sampleAt.x;
      weight+=w;
    }
  }
  return total/max(.2,weight);
}
`;
