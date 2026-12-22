import * as T from 'three';

// Directions on a uniform solar disc, expressed as horizontal displacement
// per vertical metre. The two legs share the same sample after reflection.
export const count = 32;
export const solarRadius = (0.53 * Math.PI) / 360;
export const tilt = 0.62;
export const directions = Array.from({ length: count }, (_, i) => {
  const theta = i * Math.PI * (3 - Math.sqrt(5));
  const r = Math.tan(solarRadius) * Math.sqrt((i + 0.5) / count);
  const a = r * Math.cos(theta),
    b = r * Math.sin(theta);
  return new T.Vector2((tilt + a) / (1 - tilt * a), (b * Math.hypot(1, tilt)) / (1 - tilt * a));
});

// A pair of orthographic depth projections per solar direction. Keep the
// atlas centred on the walker to retain millimetre detail at foot contact.
export function solarShadows(person: T.Group) {
  const depth = new T.DepthTexture(4096, 2048);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  const atlas = new T.WebGLRenderTarget(4096, 2048, { depthTexture: depth, format: T.RedFormat });
  const angles = { value: directions };
  const convergence = { value: 0 };
  const mat = new T.ShaderMaterial({
    uniforms: { slopes: angles, convergence, origin: { value: person.position } },
    side: T.DoubleSide,
    colorWrite: false,
    vertexShader: `
    uniform vec2 slopes[32];
    uniform vec3 origin;
    uniform float convergence;
    void main(){
      int id=gl_InstanceID;
      float s=id<32?1.:-1.;
      vec3 p=(modelMatrix*vec4(position,1.)).xyz;
      vec2 local=(p.xz-origin.xz-s*(p.y-.9)*slopes[id%32])/vec2(3.12,1.64);
      local.x/=1.-convergence*(p.y-.9);
      vec2 tile=vec2(id%8,id/8);
      gl_Position=vec4((tile+.5+local)*.25-1.,-.92*s*(p.y-.9),1.);
    }`,
    fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
  });
  const draw = instancedVisitor(person, mat, count * 2, atlas);
  function update(renderer: T.WebGLRenderer, slopes = directions, focus = 0) {
    angles.value = slopes;
    convergence.value = focus;
    draw(renderer);
  }
  return { depth, update };
}

export function instancedVisitor(
  person: T.Group,
  mat: T.Material,
  instances: number,
  atlas: T.WebGLRenderTarget,
) {
  const scene = new T.Scene();
  const copies = person.children.map((part) => {
    const mesh = new T.InstancedMesh((part as T.Mesh).geometry, mat, instances);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  });
  const view = new T.OrthographicCamera();
  return (renderer: T.WebGLRenderer) => {
    person.updateMatrixWorld(true);
    copies.forEach((mesh, i) => {
      mesh.matrix.copy(person.children[i]!.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    });
    renderer.setRenderTarget(atlas);
    renderer.render(scene, view);
  };
}
