/**
 * Base viewport system for Railbird.
 * A viewport manages its own renderer and camera, but renders a given scene.
 *
 * Rendering is on demand: a frame is drawn only after `requestRender()`.
 * Gaussian splats are expensive to rasterize, and redrawing an unchanged
 * view 60 times a second kept the GPU saturated (and starved the UI). Anything
 * that changes what the viewport shows — camera, scene content, size — must
 * call `requestRender()`. Spark calls it too, when a sort or LoD update lands.
 */

import * as THREE from "three";
import { SparkRenderer } from "@sparkjsdev/spark";

/**
 * Cap on device pixel ratio. Splat cost scales with pixel count, so a 2x
 * Retina canvas costs ~4x a 1x one. Matches neocore-online's desktop cap so
 * the preview is representative of the site.
 */
export const MAX_PIXEL_RATIO = 1.25;

export interface Viewport {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  container: HTMLElement;
  start: () => void;
  stop: () => void;
  dispose: () => void;
  resize: () => void;
  /** Schedule one frame. Cheap to call many times per frame. */
  requestRender: () => void;
}

export interface ViewportOptions {
  container: HTMLElement;
  scene: THREE.Scene;
  fov?: number;
  near?: number;
  far?: number;
  /**
   * Called before each rendered frame. Return true to request another frame
   * (e.g. while camera controls are still easing to a stop).
   */
  onFrame?: (time: number) => boolean | void;
}

export function createViewport(options: ViewportOptions): Viewport {
  const { container, scene, fov = 60, near = 0.1, far = 1000, onFrame } = options;

  // Create camera
  const camera = new THREE.PerspectiveCamera(
    fov,
    container.clientWidth / container.clientHeight,
    near,
    far
  );

  // Create renderer. MSAA does nothing for splats and costs a lot of fill rate.
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "high-performance",
  });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  container.appendChild(renderer.domElement);

  // Render loop state
  let running = false;
  let frameId: number | null = null;

  function frame(time: number) {
    frameId = null;
    const wantsAnotherFrame = onFrame?.(time) === true;
    renderer.render(scene, camera);
    if (wantsAnotherFrame) requestRender();
  }

  function requestRender() {
    if (!running || frameId !== null) return;
    frameId = requestAnimationFrame(frame);
  }

  // Splat renderer, one per WebGL context. It sorts splats for this
  // viewport's camera and asks for a redraw when a new sort order is ready.
  const spark = new SparkRenderer({ renderer, onDirty: requestRender });
  scene.add(spark);

  // Handle resize (the container can change size without a window resize,
  // e.g. the preview card expanding)
  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    requestRender();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  return {
    renderer,
    camera,
    container,
    start() {
      running = true;
      requestRender();
    },
    stop() {
      running = false;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
    },
    resize,
    requestRender,
    dispose() {
      this.stop();
      resizeObserver.disconnect();
      scene.remove(spark);
      spark.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
