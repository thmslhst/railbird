/**
 * Control Point Helper for visualizing camera rail control points.
 * Creates 3D visual representations of control points in the scene.
 *
 * Each point is drawn as a camera sphere (`cam`), a smaller look-target
 * sphere (`look`) and a line between them. Both spheres can be picked:
 * `getHandle` tells which one a raycast hit.
 */

import * as THREE from "three";
import type { CameraRailSystem, ControlPoint } from "./camera-rail";

export type ControlPointHandle = "cam" | "look";

export interface ControlPointMesh extends THREE.Group {
  pointId: string;
  setSelected: (selected: boolean) => void;
}

export interface ControlPointHelperSystem {
  // Point visualization
  createPointMesh: (point: ControlPoint) => ControlPointMesh;
  updatePointMesh: (mesh: ControlPointMesh, point: ControlPoint) => void;
  disposePointMesh: (mesh: ControlPointMesh) => void;

  // Rail path visualization
  railLine: THREE.Line | null;
  updateRailLine: (rail: CameraRailSystem, scene: THREE.Scene) => void;
  disposeRailLine: (scene: THREE.Scene) => void;

  // Cleanup
  dispose: () => void;
}

// Colors
const POINT_COLOR = 0x4a9eff; // Blue
const POINT_SELECTED_COLOR = 0xffaa00; // Orange
const LOOK_COLOR = 0x22cc44; // Green
const RAIL_LINE_COLOR = 0x888888; // Gray
const LOOK_LINE_COLOR = 0x22cc44;

/** Curve samples drawn per rail segment */
const SAMPLES_PER_SEGMENT = 32;

/** Which handle of a control point an intersected object belongs to. */
export function getHandle(object: THREE.Object3D): ControlPointHandle | null {
  if (object.name === "cam" || object.name === "look") return object.name;
  return null;
}

export function createControlPointHelperSystem(): ControlPointHelperSystem {
  // Shared geometries and materials
  const camGeometry = new THREE.SphereGeometry(0.15, 16, 16);
  const lookGeometry = new THREE.SphereGeometry(0.08, 12, 12);

  const lookMaterial = new THREE.MeshBasicMaterial({ color: LOOK_COLOR });
  const aimMaterial = new THREE.LineBasicMaterial({
    color: LOOK_COLOR,
    transparent: true,
    opacity: 0.6,
  });
  const railLineMaterial = new THREE.LineBasicMaterial({
    color: RAIL_LINE_COLOR,
  });
  const lookLineMaterial = new THREE.LineBasicMaterial({
    color: LOOK_LINE_COLOR,
    transparent: true,
    opacity: 0.35,
  });

  let railLine: THREE.Line | null = null;
  let lookLine: THREE.Line | null = null;

  function createPointMesh(point: ControlPoint): ControlPointMesh {
    // The group stays at the origin: cam and look move independently.
    const group = new THREE.Group() as ControlPointMesh;
    group.pointId = point.id;

    const cam = new THREE.Mesh(
      camGeometry,
      new THREE.MeshBasicMaterial({ color: POINT_COLOR })
    );
    cam.name = "cam";
    group.add(cam);

    const look = new THREE.Mesh(lookGeometry, lookMaterial);
    look.name = "look";
    group.add(look);

    const aim = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([point.cam, point.look]),
      aimMaterial
    );
    aim.name = "aim";
    // Not a handle: keep it out of raycasts
    aim.raycast = () => {};
    group.add(aim);

    updatePointMesh(group, point);

    group.setSelected = (selected: boolean) => {
      (cam.material as THREE.MeshBasicMaterial).color.setHex(
        selected ? POINT_SELECTED_COLOR : POINT_COLOR
      );
    };

    return group;
  }

  function updatePointMesh(mesh: ControlPointMesh, point: ControlPoint): void {
    mesh.getObjectByName("cam")?.position.copy(point.cam);
    mesh.getObjectByName("look")?.position.copy(point.look);
    const aim = mesh.getObjectByName("aim") as THREE.Line | undefined;
    aim?.geometry.setFromPoints([point.cam, point.look]);
  }

  function disposePointMesh(mesh: ControlPointMesh): void {
    // Only per-point resources: geometries and materials above are shared.
    const cam = mesh.getObjectByName("cam") as THREE.Mesh | undefined;
    (cam?.material as THREE.Material | undefined)?.dispose();
    const aim = mesh.getObjectByName("aim") as THREE.Line | undefined;
    aim?.geometry.dispose();
  }

  function sampleRail(
    rail: CameraRailSystem
  ): { cams: THREE.Vector3[]; looks: THREE.Vector3[] } {
    const count = (rail.controlPoints.length - 1) * SAMPLES_PER_SEGMENT;
    const cams: THREE.Vector3[] = [];
    const looks: THREE.Vector3[] = [];
    for (let i = 0; i <= count; i++) {
      const pose = rail.getPose(i / count);
      if (!pose) break;
      cams.push(pose.position);
      looks.push(pose.target);
    }
    return { cams, looks };
  }

  function disposeRailLine(scene: THREE.Scene): void {
    for (const line of [railLine, lookLine]) {
      if (!line) continue;
      scene.remove(line);
      line.geometry.dispose();
    }
    railLine = null;
    lookLine = null;
  }

  function updateRailLine(rail: CameraRailSystem, scene: THREE.Scene): void {
    disposeRailLine(scene);
    if (rail.controlPoints.length < 2) return;

    // Draw the actual interpolated path the camera follows, not the polyline
    // between keys: what you see in the editor is what the preview does.
    const { cams, looks } = sampleRail(rail);

    railLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(cams),
      railLineMaterial
    );
    railLine.name = "railLine";
    scene.add(railLine);

    lookLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(looks),
      lookLineMaterial
    );
    lookLine.name = "lookLine";
    scene.add(lookLine);
  }

  function dispose(): void {
    camGeometry.dispose();
    lookGeometry.dispose();
    lookMaterial.dispose();
    aimMaterial.dispose();
    railLineMaterial.dispose();
    lookLineMaterial.dispose();
  }

  return {
    createPointMesh,
    updatePointMesh,
    disposePointMesh,
    get railLine() {
      return railLine;
    },
    updateRailLine,
    disposeRailLine,
    dispose,
  };
}
