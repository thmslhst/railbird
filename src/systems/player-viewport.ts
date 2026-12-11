/**
 * Player viewport for Railbird.
 * A minimal viewport for previewing rail-driven camera animation.
 * No user controls - camera pose is set externally via setProgress().
 */

import * as THREE from "three";
import { createViewport, type Viewport } from "./viewport";
import { lerpKeyValues, type CameraRailSystem } from "./camera-rail";

export interface PlayerViewport extends Viewport {
  /** Set camera position along the rail (t ∈ [0, 1]) */
  setProgress: (t: number) => void;
  /** Get current progress value */
  getProgress: () => number;
}

export interface PlayerViewportOptions {
  container: HTMLElement;
  scene: THREE.Scene;
  rail: CameraRailSystem;
}

export function createPlayerViewport(
  options: PlayerViewportOptions
): PlayerViewport {
  const { container, scene, rail } = options;

  let currentProgress = 0;

  // Create base viewport. Lens matches neocore-online's rail camera
  // (fov from the rail, near 0.05, far 400) so the preview frames the same.
  const viewport = createViewport({
    container,
    scene,
    fov: rail.fov,
    near: 0.05,
    far: 400,
    // Applied per frame rather than per setProgress: the offset is in pixels,
    // so it must follow the canvas size when the preview card is resized.
    onFrame: () => {
      applyFrame(currentProgress);
    },
  });

  /**
   * Shift the view sideways by the keys' `frame` (lerped across keys), as
   * neocore-online does, so the subject sits where the site puts it:
   * -1 left edge … 1 right edge, without rotating the camera. neocore skips
   * this under 860px wide (text takes the full line there); the preview
   * always applies it, as it stands in for the desktop layout.
   */
  function applyFrame(t: number) {
    const camera = viewport.camera;
    const points = rail.controlPoints;
    const frame = points.some((p) => p.frame !== undefined)
      ? lerpKeyValues(points.map((p) => p.frame ?? 0), t)
      : 0;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (frame && w && h) {
      camera.setViewOffset(w, h, (-frame * w) / 2, 0, w, h);
    } else if (camera.view) {
      camera.clearViewOffset();
    }
  }

  const pose = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };

  // Place the camera on the rail and aim it at the rail's look target,
  // as neocore-online does: position from the cam curve, then lookAt.
  function updateCameraFromRail(t: number) {
    const camera = viewport.camera;
    if (camera.fov !== rail.fov) {
      camera.fov = rail.fov;
      camera.updateProjectionMatrix();
    }
    if (rail.getPose(t, pose)) {
      camera.position.copy(pose.position);
      camera.lookAt(pose.target);
    }
    viewport.requestRender();
  }

  // Initialize with t=0
  updateCameraFromRail(0);

  // Override dispose to clean up player-specific resources
  const originalDispose = viewport.dispose.bind(viewport);

  return {
    ...viewport,
    setProgress(t: number) {
      currentProgress = Math.max(0, Math.min(1, t));
      updateCameraFromRail(currentProgress);
    },
    getProgress() {
      return currentProgress;
    },
    dispose() {
      originalDispose();
    },
  };
}
