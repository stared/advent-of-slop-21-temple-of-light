import * as T from 'three';

// A low layer of entrained spray above each trough. Solve transport of
// mist concentration, with a source proportional to the impulse delivered
// to the water. Mean upward entrainment, turbulent diffusion and fallout
// are approximations. The edges are open and the water absorbs spray.
const spacing = 0.25,
  dt = 0.1,
  height = 12;
const mix = (0.048 * dt) / spacing ** 2,
  rise = (0.41 * dt) / spacing,
  survival = Math.exp(-0.69 * dt);
export function plume(x0: number, z0: number, width: number, depth: number) {
  const nx = width / spacing,
    nz = depth / spacing,
    plane = nx * nz;
  let a = new Float32Array(plane * height),
    b = new Float32Array(a.length);
  const input = new Float32Array(plane);
  const data = new Uint8Array(a.length * 2);
  const texture = new T.Data3DTexture(data, nx, nz, height);
  texture.format = T.RGFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const blend = { value: 0 };
  function splash(x: number, z: number, impulse: number) {
    const u = Math.floor((x - x0) / spacing),
      v = Math.floor((z - z0) / spacing);
    if (u >= 0 && u < nx && v >= 0 && v < nz) input[v * nx + u]! += impulse;
  }
  function step(time: number) {
    blend.value = (time % 6) / 6;
    if (time % 6) return;
    for (let i = 0; i < plane; i++) {
      // Scale concentration by momentum delivered per unit area.
      a[i]! += (input[i]! * 0.105) / (spacing * spacing);
    }
    input.fill(0);
    for (let y = 0; y < height; y++)
      for (let z = 1; z < nz - 1; z++)
        for (let x = 1; x < nx - 1; x++) {
          const i = y * plane + z * nx + x;
          const below = y ? a[i - plane]! : 0;
          const above = y + 1 < height ? a[i + plane]! : 0;
          b[i] =
            survival *
            ((1 - 6 * mix - rise) * a[i]! +
              mix * (a[i + 1]! + a[i - 1]! + a[i - nx]! + a[i + nx]! + below + above) +
              rise * below);
          data[2 * i] = data[2 * i + 1]!;
          data[2 * i + 1] = Math.min(255, Math.round(255 * b[i]!));
        }
    [a, b] = [b, a];
    texture.needsUpdate = true;
  }
  return { splash, step, texture, blend };
}

// Ray-box clipping keeps a low layer of spray resolved even across a hall.
// Short reflected paths start on the water plane, not at a virtual eye.
export const sprayAir = `
uniform highp sampler3D rainMist,jetMist;
uniform float rainMix,jetMix;
float mistPath(highp sampler3D field,float alpha,vec3 start,vec3 delta,vec3 origin,vec3 size){
  vec3 a=(start-origin)/size;
  vec3 d=delta/size;
  vec3 inv=1./mix(d,vec3(1.e-7),lessThan(abs(d),vec3(1.e-7)));
  vec3 x=-a*inv,y=(1.-a)*inv;
  vec3 lo=min(x,y),hi=max(x,y);
  float nearT=max(0.,max(lo.x,max(lo.y,lo.z)));
  float farT=min(1.,min(hi.x,min(hi.y,hi.z)));
  if(farT<=nearT)return 0.;
  float stride=(farT-nearT)/16.;
  vec2 amount=vec2(0.);
  for(int i=0;i<16;i++){
    vec3 local=a+d*(nearT+(float(i)+.5)*stride);
    amount+=textureLod(field,local.xzy,0.).rg;
  }
  return mix(amount.r,amount.g,alpha)*stride*length(delta);
}
vec2 sprayDepth(vec3 a,vec3 b){
  if(min(a.y,b.y)>3.)return vec2(0.);
  return vec2(
    mistPath(rainMist,rainMix,a,b-a,vec3(-7.5,0.,-43.),vec3(15.,3.,5.)),
    mistPath(jetMist,jetMix,a,b-a,vec3(2.,0.,-61.5),vec3(4.,3.,9.))
  )*.64;
}
float wetPath(vec3 a,vec3 b){
  vec2 layer=sprayDepth(a,b);
  return exp(-dry*distance(a,b)-layer.x-layer.y);
}
`;
