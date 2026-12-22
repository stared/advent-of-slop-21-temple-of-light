import { Matrix4, Frustum, Box3, WebGLRenderTarget, Plane, Vector3, Vector4, PerspectiveCamera } from 'three';

const clip = new Vector4(),
  farCorner = new Vector4(),
  axis = new Vector3(),
  plane = new Plane();

// Reflect the camera basis, then replace the depth row by a near plane
// coplanar with the silvering (Lengyel's oblique frustum). The far corner
// most distant from the mirror stays on the far plane. The reflected
// horizontal axis is reversed, so sample at 1-u in the surface shader.
export function mirrorCamera(
  eye: PerspectiveCamera,
  image: PerspectiveCamera,
  origin: Vector3,
  normal: Vector3,
) {
  image.copy(eye);
  image.position.sub(origin).reflect(normal).add(origin);
  image.up.applyQuaternion(eye.quaternion).reflect(normal);
  image.lookAt(eye.getWorldDirection(axis).reflect(normal).add(image.position));
  image.updateMatrixWorld();
  plane.setFromNormalAndCoplanarPoint(normal, origin);
  plane.constant -= 0.001;
  plane.applyMatrix4(image.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  farCorner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(image.projectionMatrixInverse);
  const reach = clip.dot(farCorner);
  if (reach <= 0) return false;
  clip.multiplyScalar(2 / reach);
  const m = image.projectionMatrix.elements;
  m[2] = clip.x;
  m[6] = clip.y;
  m[10] = clip.z + 1;
  m[14] = clip.w;
  image.projectionMatrixInverse.copy(image.projectionMatrix).invert();
  return true;
}

const point = new Vector3(),
  lens = new Matrix4(),
  frustum = new Frustum();
export function reflectPatch(
  eye: PerspectiveCamera,
  copy: PerspectiveCamera,
  target: WebGLRenderTarget,
  { normal, centre, bounds, corners }: { normal: Vector3; centre: Vector3; bounds: Box3; corners: Vector3[] },
) {
  if (point.subVectors(eye.position, centre).dot(normal) <= 0) return false;
  lens.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
  if (!frustum.setFromProjectionMatrix(lens).intersectsBox(bounds)) return false;
  // Bound the reflected ray bundle by the projected mirror. Reflection
  // reverses the horizontal texture coordinate. Retina pixels are already
  // included in the render target size. Pad for bilinear reconstruction.
  const { width: w, height: h } = target;
  let left = w,
    right = 0,
    bottom = h,
    top = 0;
  for (const corner of corners) {
    point.copy(corner).applyMatrix4(eye.matrixWorldInverse);
    if (point.z >= -eye.near) {
      left = bottom = 0;
      right = w;
      top = h;
      break;
    }
    point.applyMatrix4(eye.projectionMatrix);
    const x = (0.5 - 0.5 * point.x) * w,
      y = (0.5 + 0.5 * point.y) * h;
    left = Math.min(left, Math.floor(x) - 3);
    right = Math.max(right, Math.ceil(x) + 3);
    bottom = Math.min(bottom, Math.floor(y) - 3);
    top = Math.max(top, Math.ceil(y) + 3);
  }
  if (left >= right || bottom >= top) return false;
  target.scissor.set(left, bottom, right - left, top - bottom);
  target.scissorTest = true;
  return mirrorCamera(eye, copy, centre, normal);
}
