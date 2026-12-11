/**
 * Camera Rail system for Railbird.
 *
 * A rail is an ordered list of keys. Each key stores where the camera is
 * (`cam`) and the point it looks at (`look`). t ∈ [0, 1] maps to a pose by
 * sampling two centripetal Catmull-Rom curves — one through the cams, one
 * through the looks — exactly as neocore-online's `lib/splat-rail.ts` does, so
 * a rail designed here moves the camera identically on the site.
 *
 * Key i sits at t = i / (n - 1): `CatmullRomCurve3.getPoint` is parametrised
 * per segment, not by arc length.
 *
 * The rail is pure data + math: no scroll, no UI, no React, no scene content.
 * Applying a pose to a camera (`camera.position = position`,
 * `camera.lookAt(target)`) is the consumer's job.
 */

import * as THREE from "three";

/** Field of view neocore-online renders the rail with. */
export const DEFAULT_RAIL_FOV = 50;

/** Interpolation shared with neocore-online: centripetal Catmull-Rom. */
export const RAIL_CURVE_TYPE = "centripetal" as const;
export const RAIL_CURVE_TENSION = 0.5;

export type Vec3Tuple = [number, number, number];

export interface ControlPoint {
  id: string;
  /** Camera position */
  cam: THREE.Vector3;
  /** Look-at target */
  look: THREE.Vector3;
}

/** Serializable form of a control point. */
export interface ControlPointData {
  id: string;
  cam: Vec3Tuple;
  look: Vec3Tuple;
}

/** Serializable form of the whole rail. */
export interface RailData {
  fov: number;
  points: ControlPointData[];
}

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface CameraRailSystem {
  controlPoints: ControlPoint[];
  /** Vertical field of view, degrees */
  fov: number;

  // Control point management
  addPoint: (cam: THREE.Vector3, look: THREE.Vector3) => ControlPoint;
  removePoint: (id: string) => void;
  updatePoint: (
    id: string,
    patch: { cam?: THREE.Vector3; look?: THREE.Vector3 }
  ) => void;
  getPoint: (id: string) => ControlPoint | undefined;
  reorderPoint: (id: string, newIndex: number) => void;
  /** Transform every key (e.g. to move a rail into another world space). */
  applyMatrix4: (matrix: THREE.Matrix4) => void;

  // Rail interpolation
  getPose: (t: number, out?: CameraPose) => CameraPose | null;

  // Serialization
  toJSON: () => RailData;
  fromJSON: (data: RailData) => void;

  // Cleanup
  dispose: () => void;
}

let pointCounter = 0;

function generatePointId(): string {
  return `cp_${Date.now()}_${pointCounter++}`;
}

const toTuple = (v: THREE.Vector3): Vec3Tuple => [v.x, v.y, v.z];
const fromTuple = (a: Vec3Tuple) => new THREE.Vector3(a[0], a[1], a[2]);

export function createCameraRailSystem(): CameraRailSystem {
  const controlPoints: ControlPoint[] = [];
  let fov = DEFAULT_RAIL_FOV;

  // Reused curves. Their point lists are re-pointed at the current keys on
  // every sample: a CatmullRomCurve3 precomputes nothing, so this is free and
  // can never go stale when points are edited.
  const camCurve = new THREE.CatmullRomCurve3(
    [],
    false,
    RAIL_CURVE_TYPE,
    RAIL_CURVE_TENSION
  );
  const lookCurve = new THREE.CatmullRomCurve3(
    [],
    false,
    RAIL_CURVE_TYPE,
    RAIL_CURVE_TENSION
  );

  function addPoint(cam: THREE.Vector3, look: THREE.Vector3): ControlPoint {
    const point: ControlPoint = {
      id: generatePointId(),
      cam: cam.clone(),
      look: look.clone(),
    };
    controlPoints.push(point);
    return point;
  }

  function removePoint(id: string): void {
    const index = controlPoints.findIndex((p) => p.id === id);
    if (index !== -1) {
      controlPoints.splice(index, 1);
    }
  }

  function updatePoint(
    id: string,
    patch: { cam?: THREE.Vector3; look?: THREE.Vector3 }
  ): void {
    const point = controlPoints.find((p) => p.id === id);
    if (!point) return;
    if (patch.cam) point.cam.copy(patch.cam);
    if (patch.look) point.look.copy(patch.look);
  }

  function getPoint(id: string): ControlPoint | undefined {
    return controlPoints.find((p) => p.id === id);
  }

  function reorderPoint(id: string, newIndex: number): void {
    const currentIndex = controlPoints.findIndex((p) => p.id === id);
    if (currentIndex === -1) return;

    const [point] = controlPoints.splice(currentIndex, 1);
    const clampedIndex = Math.max(0, Math.min(newIndex, controlPoints.length));
    controlPoints.splice(clampedIndex, 0, point);
  }

  function applyMatrix4(matrix: THREE.Matrix4): void {
    for (const p of controlPoints) {
      p.cam.applyMatrix4(matrix);
      p.look.applyMatrix4(matrix);
    }
  }

  function getPose(t: number, out?: CameraPose): CameraPose | null {
    if (controlPoints.length === 0) return null;

    const pose = out ?? {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
    };

    if (controlPoints.length === 1) {
      pose.position.copy(controlPoints[0].cam);
      pose.target.copy(controlPoints[0].look);
      return pose;
    }

    const clampedT = Math.max(0, Math.min(1, t));
    camCurve.points = controlPoints.map((p) => p.cam);
    lookCurve.points = controlPoints.map((p) => p.look);
    camCurve.getPoint(clampedT, pose.position);
    lookCurve.getPoint(clampedT, pose.target);
    return pose;
  }

  function toJSON(): RailData {
    return {
      fov,
      points: controlPoints.map((p) => ({
        id: p.id,
        cam: toTuple(p.cam),
        look: toTuple(p.look),
      })),
    };
  }

  function fromJSON(data: RailData): void {
    fov = data.fov;
    controlPoints.length = 0;
    for (const d of data.points) {
      controlPoints.push({
        id: d.id,
        cam: fromTuple(d.cam),
        look: fromTuple(d.look),
      });
    }
  }

  function dispose(): void {
    controlPoints.length = 0;
  }

  return {
    controlPoints,
    get fov() {
      return fov;
    },
    set fov(value: number) {
      fov = value;
    },
    addPoint,
    removePoint,
    updatePoint,
    getPoint,
    reorderPoint,
    applyMatrix4,
    getPose,
    toJSON,
    fromJSON,
    dispose,
  };
}
