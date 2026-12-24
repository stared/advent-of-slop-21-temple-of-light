import * as T from 'three';
import { vertexShader, entranceAir } from './light.ts';

// Blend the last span of entrance air over whatever is visible beyond
// an opening, including when seen in a planar reflection.
export function airPortal(uniforms: Record<string, T.IUniform>, width: number, height: number) {
  const pane = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: entranceAir,
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.SrcAlphaFactor,
    }),
  );
  pane.renderOrder = 10;
  return pane;
}
