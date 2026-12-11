/**
 * Content rig for Railbird.
 *
 * Scene content is placed under a rig that puts it in a predictable world
 * space, the same one neocore-online uses (`lib/splat-rail.ts`):
 *
 * - rig rotation: quaternion (1, 0, 0, 0) — 180° about X, which turns the
 *   usual Y-down splat captures upright
 * - rig scale: the content's largest bounding-box dimension becomes NORM (10)
 * - content offset: the content is re-centred on its bounding-box centre
 *
 * Rail coordinates are expressed in this world space, so a rail exported from
 * Railbird lands on the same spot of the same model on the site.
 *
 * Format-agnostic: fitting only needs a bounding box in the content's own
 * coordinates (Spark's `SplatMesh.getBoundingBox()`, `Box3.setFromObject`…).
 */

import * as THREE from "three";

/** Size of the content's largest bounding-box dimension, in world units. */
export const CONTENT_NORM = 10;

/** Rig orientation shared with neocore-online. */
export const CONTENT_ROTATION: Readonly<THREE.Quaternion> = new THREE.Quaternion(
  1,
  0,
  0,
  0
);

export function createContentRig(): THREE.Group {
  const rig = new THREE.Group();
  rig.name = "contentRig";
  rig.quaternion.copy(CONTENT_ROTATION);
  return rig;
}

/**
 * Scale the rig and offset `content` (a child of the rig) so the content is
 * centred at the world origin with its largest dimension equal to CONTENT_NORM.
 * `localBox` is the content's bounding box in its own coordinates.
 */
export function fitContentToRig(
  rig: THREE.Object3D,
  content: THREE.Object3D,
  localBox: THREE.Box3
): void {
  if (localBox.isEmpty()) return;
  const size = localBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  rig.scale.setScalar(CONTENT_NORM / maxDim);
  content.position.copy(localBox.getCenter(new THREE.Vector3())).negate();
  rig.updateMatrixWorld(true);
}

/** Put content back in the rig unfitted (no scale, no offset). */
export function resetContentRig(rig: THREE.Object3D): void {
  rig.scale.setScalar(1);
  rig.updateMatrixWorld(true);
}

/**
 * Matrix taking a point from Railbird's pre-rig world space (content at the
 * origin, rotated by CONTENT_ROTATION, unscaled — how rails were stored before
 * the rig existed) to the fitted rig's world space. `content` must already be
 * fitted with `fitContentToRig`.
 */
export function legacyToRigWorldMatrix(content: THREE.Object3D): THREE.Matrix4 {
  content.updateWorldMatrix(true, false);
  const legacyContentToWorld = new THREE.Matrix4().makeRotationFromQuaternion(
    CONTENT_ROTATION
  );
  return content.matrixWorld
    .clone()
    .multiply(legacyContentToWorld.invert());
}
