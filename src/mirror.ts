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
  // eye.up is the hint supplied to lookAt. For a virtual eye that hint
  // is already world-space. Extract the actual basis from the orientation.
  image.up.set(0, 1, 0).applyQuaternion(eye.quaternion).reflect(normal);
  image.lookAt(eye.getWorldDirection(axis).reflect(normal).add(image.position));
  image.updateMatrixWorld();
  plane.setFromNormalAndCoplanarPoint(normal, origin);
  // Horizontal reflectors are hidden during this pass. Keep one quarter
  // millimetre of overlap so that precision at grazing angles cannot
  // open a light leak underneath a flush frame or plinth.
  plane.constant += normal.y === 1 ? 0.00025 : -0.001;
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

// A point on a horizontal reflector must lie below the horizon. Bound
// every such primary ray, including those from an off-centre projection.
// Pad for the largest normal displacement (.19 * .315 plus grain) and
// bilinear sampling of levels up to mip 6 in the rough stone reflection.
export function floorRows(eye: PerspectiveCamera, height: number) {
  const m = eye.matrixWorld.elements,
    lens = eye.projectionMatrix.elements;
  if (m[5]! <= 0) return height;
  const upper = m[9]! + (Math.abs(m[1]!) + Math.abs(m[1]! * lens[8]!)) / lens[0]!;
  const top = ((upper * lens[5]!) / m[5]! - lens[9]! + 1) * 0.5;
  if (top <= 0) return 0;
  return Math.min(height, Math.ceil(height * (top + 0.07)) + 96);
}

// A second reflection reverses the first reflection's horizontal crop.
// Floor and plate need not have the same resolution. Allow for the
// displaced roughness lobe and the footprint of the roughest mip level.
// Ripples can point outside that lobe, so retain their entire image.
export function reflectedRegion(
  eye: PerspectiveCamera,
  plate: WebGLRenderTarget,
  floor: WebGLRenderTarget,
  ripples: boolean,
) {
  const { width: w, height: h } = floor;
  const rows = floorRows(eye, h);
  if (!rows) return false;
  const box = plate.scissor;
  const left = ripples ? 0 : Math.max(0, Math.floor(w * (1 - (box.x + box.z) / plate.width - 0.07)) - 24);
  const right = ripples ? w : Math.min(w, Math.ceil(w * (1 - box.x / plate.width + 0.07)) + 24);
  const bottom = ripples ? 0 : Math.max(0, Math.floor(h * (box.y / plate.height - 0.07)) - 24);
  const top = ripples ? rows : Math.min(rows, Math.ceil(h * ((box.y + box.w) / plate.height + 0.07)) + 24);
  if (bottom >= top || left >= right) return false;
  floor.scissor.set(left, bottom, right - left, top - bottom);
  floor.scissorTest = true;
  return true;
}
