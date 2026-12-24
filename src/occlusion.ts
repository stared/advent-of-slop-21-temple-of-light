import * as T from 'three';

// These batches overlap heavily in the doorways. Resolve the visible
// surface first, before integrating sunlight, shadow samples and mist.
// Only opaque batches are eligible. Use exactly the same vertex shader
// for the moving surfaces and all virtual cameras.
export function depthFirst(scene: T.Object3D, materials: T.ShaderMaterial[]) {
  const passes = new Map(
    materials.map((mat) => [
      mat,
      new T.ShaderMaterial({
        vertexShader: mat.vertexShader,
        fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
        uniforms: mat.uniforms,
        side: mat.side,
        colorWrite: false,
      }),
    ]),
  );
  const opaque: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = [];
  scene.traverse((object) => {
    if (object instanceof T.Mesh && passes.has(object.material)) opaque.push(object);
  });
  for (const mesh of opaque) {
    const prepass = new T.Mesh(mesh.geometry, passes.get(mesh.material)!);
    prepass.renderOrder = -1;
    prepass.raycast = () => {};
    mesh.add(prepass);
  }
}
