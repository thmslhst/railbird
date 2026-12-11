"use client";

/**
 * EditorView - React component for the camera rail editor.
 * Provides a fullscreen view with OrbitControls and a grid.
 * React handles lifecycle; Three.js objects live in refs.
 */

import * as THREE from "three";
import { useEffect, useRef, useCallback, type RefObject } from "react";
import { SplatMesh } from "@sparkjsdev/spark";
import { createSceneSystem, type SceneSystem } from "@/systems/scene";
import {
  createEditorViewport,
  type EditorViewport,
} from "@/systems/editor-viewport";
import {
  createCameraRailSystem,
  type CameraRailSystem,
  type ControlPoint,
  type KeyMetaPatch,
  type RailData,
} from "@/systems/camera-rail";
import { storageGet, storageSet } from "@/lib/storage";
import {
  createControlPointHelperSystem,
  getHandle,
  type ControlPointHandle,
  type ControlPointHelperSystem,
  type ControlPointMesh,
} from "@/systems/control-point-helper";
import {
  createContentRig,
  fitContentToRig,
  legacyToRigWorldMatrix,
  resetContentRig,
} from "@/systems/content-rig";
import type { EditorMode } from "./RailEditor";

const RAIL_STORAGE_KEY = "railbird:cameraRail";
/** Dragging a point changes the rail every frame; persist once it settles. */
const PERSIST_DELAY_MS = 250;

/** Loading status of the scene content, reported to the UI. */
export type ContentLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready" }
  | { status: "error"; url: string };

/**
 * Rail edits made from the UI panels. They go through the editor so it can
 * refresh its helpers, notify the parent and persist — the panels never
 * touch the rail or Three.js objects themselves.
 */
export interface EditorController {
  /** Set or clear (undefined) a key's neocore fields: at, opacity, frame… */
  updatePointMeta: (id: string, patch: KeyMetaPatch) => void;
  /** Replace the whole rail, e.g. with an imported neocore RAIL */
  replaceRail: (data: RailData) => void;
}

interface EditorViewProps {
  /** Content to load; null while the app is still deciding which model to show */
  splatUrl: string | null;
  className?: string;
  mode: EditorMode;
  selectedPointId: string | null;
  onPointsChange: (points: ControlPoint[]) => void;
  onSelectPoint: (id: string | null) => void;
  onModeChange: (mode: EditorMode) => void;
  /** Optional external scene system (for sharing with PlayerView) */
  sceneSystem?: SceneSystem;
  /** Optional external rail system (for sharing with PlayerView) */
  railSystem?: CameraRailSystem;
  /** Called when internal systems are initialized (if not provided externally) */
  onSystemsReady?: (scene: SceneSystem, rail: CameraRailSystem) => void;
  /** Called as the content starts loading, finishes, or fails */
  onLoadStateChange?: (state: ContentLoadState) => void;
  /** Filled with the editor's controller while it is mounted */
  controllerRef?: RefObject<EditorController | null>;
}

export function EditorView({
  splatUrl,
  className,
  mode,
  selectedPointId,
  onPointsChange,
  onSelectPoint,
  onModeChange,
  sceneSystem: externalSceneSystem,
  railSystem: externalRailSystem,
  onSystemsReady,
  onLoadStateChange,
  controllerRef,
}: EditorViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneSystem | null>(null);
  const viewportRef = useRef<EditorViewport | null>(null);
  const splatRef = useRef<SplatMesh | null>(null);
  /** Parent of the content: puts it in the world space rails are authored in */
  const rigRef = useRef<THREE.Group | null>(null);
  /**
   * True while the rail loaded from storage is still in the pre-rig world
   * space (saved by an older Railbird). It is converted, once, as soon as a
   * model has loaded and its bounding box is known.
   */
  const railIsLegacyRef = useRef(false);
  const railRef = useRef<CameraRailSystem | null>(null);
  const helperRef = useRef<ControlPointHelperSystem | null>(null);
  const pointMeshesRef = useRef<Map<string, ControlPointMesh>>(new Map());

  // For drag handling: which handle (camera or look target) is being dragged
  const draggingHandleRef = useRef<ControlPointHandle | null>(null);
  const dragPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycasterRef = useRef(new THREE.Raycaster());
  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistRail = useCallback((rail: CameraRailSystem) => {
    storageSet(RAIL_STORAGE_KEY, {
      rail: rail.toJSON(),
      space: railIsLegacyRef.current ? "legacy" : "rig",
    });
  }, []);

  // Sync point meshes with control points
  const syncPointMeshes = useCallback(() => {
    const sceneSystem = sceneRef.current;
    const rail = railRef.current;
    const helper = helperRef.current;
    if (!sceneSystem || !rail || !helper) return;

    const meshes = pointMeshesRef.current;
    const points = rail.controlPoints;

    // Remove meshes for deleted points
    for (const [id, mesh] of meshes) {
      if (!points.find((p) => p.id === id)) {
        sceneSystem.remove(mesh);
        helper.disposePointMesh(mesh);
        meshes.delete(id);
      }
    }

    // Add/update meshes for existing points
    for (const point of points) {
      let mesh = meshes.get(point.id);
      if (!mesh) {
        mesh = helper.createPointMesh(point);
        meshes.set(point.id, mesh);
        sceneSystem.add(mesh);
      } else {
        helper.updatePointMesh(mesh, point);
      }
      mesh.setSelected(point.id === selectedPointId);
    }

    // Update rail line
    helper.updateRailLine(rail, sceneSystem.scene);

    // Notify parent of changes
    onPointsChange([...points]);

    viewportRef.current?.requestRender();

    // Persist to storage (debounced: a drag fires this on every pointer move)
    if (persistTimeoutRef.current !== null) clearTimeout(persistTimeoutRef.current);
    persistTimeoutRef.current = setTimeout(() => {
      persistTimeoutRef.current = null;
      persistRail(rail);
    }, PERSIST_DELAY_MS);
  }, [selectedPointId, onPointsChange, persistRail]);

  // Latest syncPointMeshes for async callbacks (model load), which must not
  // re-run — and reload the model — every time the selection changes
  const syncPointMeshesRef = useRef(syncPointMeshes);
  useEffect(() => {
    syncPointMeshesRef.current = syncPointMeshes;
  }, [syncPointMeshes]);

  // Initialize scene and viewport once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Use external systems if provided, otherwise create internal ones
    const ownsScene = !externalSceneSystem;
    const ownsRail = !externalRailSystem;

    const sceneSystem = externalSceneSystem ?? createSceneSystem();
    sceneRef.current = sceneSystem;

    const rig = createContentRig();
    rigRef.current = rig;
    sceneSystem.add(rig);

    // Create editor viewport
    const viewport = createEditorViewport({
      container,
      scene: sceneSystem.scene,
    });
    viewportRef.current = viewport;
    viewport.start();

    // Use external or create camera rail system
    const rail = externalRailSystem ?? createCameraRailSystem();
    railRef.current = rail;

    // Load stored rail data if we created the rail system
    if (!externalRailSystem) {
      const stored = storageGet(RAIL_STORAGE_KEY);
      if (stored && stored.rail.points.length > 0) {
        rail.fromJSON(stored.rail);
        railIsLegacyRef.current = stored.space === "legacy";
      }
    }

    // Create control point helper system
    const helper = createControlPointHelperSystem();
    helperRef.current = helper;

    // Sync meshes to show loaded control points
    // (deferred to allow helper to be set first)
    const initialSyncId = requestAnimationFrame(() => {
      syncPointMeshes();
    });

    // Notify parent of systems (for sharing with PlayerView)
    onSystemsReady?.(sceneSystem, rail);

    return () => {
      cancelAnimationFrame(initialSyncId);

      // Flush a pending save so the last edit isn't lost
      if (persistTimeoutRef.current !== null) {
        clearTimeout(persistTimeoutRef.current);
        persistTimeoutRef.current = null;
        persistRail(rail);
      }

      // Clean up point meshes
      const meshes = pointMeshesRef.current;
      for (const [, mesh] of meshes) {
        sceneSystem.remove(mesh);
        helper.disposePointMesh(mesh);
      }
      meshes.clear();

      helper.disposeRailLine(sceneSystem.scene);
      helper.dispose();

      // Only dispose systems we own
      if (ownsRail) rail.dispose();
      sceneSystem.remove(rig);
      viewport.dispose();
      if (ownsScene) sceneSystem.dispose();

      viewportRef.current = null;
      sceneRef.current = null;
      splatRef.current = null;
      rigRef.current = null;
      railRef.current = null;
      helperRef.current = null;
    };
  }, [externalSceneSystem, externalRailSystem, onSystemsReady, persistRail]);

  // Load/swap splat when URL changes
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;

    // Remove existing splat if any
    if (splatRef.current) {
      rig.remove(splatRef.current);
      splatRef.current.dispose();
      splatRef.current = null;
      viewportRef.current?.requestRender();
    }

    if (!splatUrl) {
      onLoadStateChange?.({ status: "idle" });
      return;
    }

    // Load and add the new splat
    onLoadStateChange?.({ status: "loading" });
    const splat = new SplatMesh({ url: splatUrl });
    // Under the content rig: oriented, centred and sized once its bounds are known
    resetContentRig(rig);
    splatRef.current = splat;
    rig.add(splat);

    let isCurrent = true;
    splat.initialized.then(
      () => {
        if (!isCurrent) return;
        fitContentToRig(rig, splat, splat.getBoundingBox());

        // A rail saved before the rig existed: move it into the rig's space
        const rail = railRef.current;
        if (rail && railIsLegacyRef.current) {
          rail.applyMatrix4(legacyToRigWorldMatrix(splat));
          railIsLegacyRef.current = false;
          syncPointMeshesRef.current();
        }

        viewportRef.current?.requestRender();
        onLoadStateChange?.({ status: "ready" });
      },
      (error: unknown) => {
        console.error("[railbird] Failed to load model:", splatUrl, error);
        if (isCurrent) onLoadStateChange?.({ status: "error", url: splatUrl });
      }
    );

    return () => {
      isCurrent = false;
      if (splatRef.current) {
        splatRef.current.removeFromParent();
        splatRef.current.dispose();
        splatRef.current = null;
        viewportRef.current?.requestRender();
      }
    };
  }, [splatUrl, onLoadStateChange]);

  // Update selection visualization when selectedPointId changes
  useEffect(() => {
    const meshes = pointMeshesRef.current;
    for (const [id, mesh] of meshes) {
      mesh.setSelected(id === selectedPointId);
    }
    viewportRef.current?.requestRender();
  }, [selectedPointId]);

  // Handle click/drag events based on mode
  useEffect(() => {
    const container = containerRef.current;
    const viewport = viewportRef.current;
    if (!container || !viewport) return;

    const raycaster = raycasterRef.current;
    const dragPlane = dragPlaneRef.current;

    function getMousePosition(event: MouseEvent): THREE.Vector2 {
      const rect = container!.getBoundingClientRect();
      return new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
    }

    function getIntersectionPoint(event: MouseEvent): THREE.Vector3 | null {
      const camera = viewport!.camera;
      const mouse = getMousePosition(event);
      raycaster.setFromCamera(mouse, camera);

      // Intersect with the drag plane (set dynamically based on camera view)
      const intersection = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(dragPlane, intersection)) {
        return intersection;
      }
      return null;
    }

    // Update drag plane to face the camera, passing through a given point
    function updateDragPlaneFromCamera(throughPoint: THREE.Vector3) {
      const camera = viewport!.camera;
      const cameraDirection = new THREE.Vector3();
      camera.getWorldDirection(cameraDirection);
      dragPlane.setFromNormalAndCoplanarPoint(cameraDirection, throughPoint);
    }

    interface HitResult {
      pointId: string;
      handle: ControlPointHandle;
    }

    function getHitHandle(event: MouseEvent): HitResult | null {
      const camera = viewport!.camera;
      const mouse = getMousePosition(event);
      raycaster.setFromCamera(mouse, camera);

      const meshes = Array.from(pointMeshesRef.current.values());
      for (const hit of raycaster.intersectObjects(meshes, true)) {
        const handle = getHandle(hit.object);
        const mesh = hit.object.parent as ControlPointMesh | null;
        if (handle && mesh && "pointId" in mesh) {
          return { pointId: mesh.pointId, handle };
        }
      }
      return null;
    }

    function handlePointerDown(event: MouseEvent) {
      if (event.button !== 0) return; // Left click only

      const rail = railRef.current;
      if (!rail) return;

      if (mode === "create") {
        // New points are placed on a camera-facing plane through what the
        // editor orbits around, and look at it
        const target = viewport!.controls.target.clone();
        updateDragPlaneFromCamera(target);

        const cam = getIntersectionPoint(event);
        if (cam) {
          rail.addPoint(cam, target);
          syncPointMeshes();
          // Auto-switch back to select mode after adding a point
          onModeChange("select");
        }
      } else if (mode === "select") {
        const hit = getHitHandle(event);
        if (hit) {
          onSelectPoint(hit.pointId);

          // Drag on a camera-facing plane through the grabbed handle
          const point = rail.getPoint(hit.pointId);
          if (point) {
            updateDragPlaneFromCamera(point[hit.handle]);
          }
          draggingHandleRef.current = hit.handle;
          viewport!.controls.enabled = false;
        } else {
          // Clicked on empty space - deselect
          onSelectPoint(null);
        }
      }
    }

    function handlePointerMove(event: MouseEvent) {
      const handle = draggingHandleRef.current;
      if (mode !== "select" || !selectedPointId || !handle) return;

      const rail = railRef.current;
      if (!rail) return;

      const position = getIntersectionPoint(event);
      if (position) {
        rail.updatePoint(selectedPointId, { [handle]: position });
        syncPointMeshes();
      }
    }

    function handlePointerUp() {
      if (draggingHandleRef.current) {
        draggingHandleRef.current = null;
        viewport!.controls.enabled = true;
      }
    }

    // Only add listeners if in create or select mode
    if (mode === "create" || mode === "select") {
      container.addEventListener("pointerdown", handlePointerDown);
      container.addEventListener("pointermove", handlePointerMove);
      container.addEventListener("pointerup", handlePointerUp);
      container.addEventListener("pointerleave", handlePointerUp);
    }

    return () => {
      container.removeEventListener("pointerdown", handlePointerDown);
      container.removeEventListener("pointermove", handlePointerMove);
      container.removeEventListener("pointerup", handlePointerUp);
      container.removeEventListener("pointerleave", handlePointerUp);
    };
  }, [mode, selectedPointId, syncPointMeshes, onSelectPoint, onModeChange]);

  // Expose rail edits to the UI panels
  useEffect(() => {
    if (!controllerRef) return;
    controllerRef.current = {
      updatePointMeta(id, patch) {
        const rail = railRef.current;
        if (!rail) return;
        rail.updatePoint(id, patch);
        syncPointMeshes();
      },
      replaceRail(data) {
        const rail = railRef.current;
        if (!rail) return;
        rail.fromJSON(data);
        // Imported rails are in neocore's world space, which is the rig's
        railIsLegacyRef.current = false;
        onSelectPoint(null);
        syncPointMeshes();
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [controllerRef, onSelectPoint, syncPointMeshes]);

  // Expose delete functionality
  useEffect(() => {
    // Store delete function on window for RailEditor to call
    // This is a simple approach; could use context or refs for cleaner API
    (window as unknown as { __deleteControlPoint: (id: string) => void }).__deleteControlPoint = (id: string) => {
      const rail = railRef.current;
      if (!rail) return;

      rail.removePoint(id);
      if (selectedPointId === id) {
        onSelectPoint(null);
      }
      syncPointMeshes();
    };

    return () => {
      delete (window as unknown as { __deleteControlPoint?: (id: string) => void }).__deleteControlPoint;
    };
  }, [selectedPointId, onSelectPoint, syncPointMeshes]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: "100%", height: "100%", cursor: mode === "create" ? "crosshair" : "default" }}
    />
  );
}
