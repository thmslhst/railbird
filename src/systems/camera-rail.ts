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
 * Each key may also carry neocore-online's per-key fields (`at`, `anchor`,
 * `opacity`, `frame`, `scatter`, `mark` — see `KeyMeta`). They are data that
 * travels with the key for the site to use; `getPose` ignores them.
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

/**
 * Optional per-key data from neocore-online's `RAIL.keys`. Not used by the
 * rail itself: it is carried through edits, storage and export unchanged.
 */
export interface KeyMeta {
  /** id of the DOM element the key is pinned to on the site */
  at?: string;
  /** Key reached when the element's top ('start') or bottom ('end') meets the viewport edge, instead of its centre */
  anchor?: KeyAnchor;
  /** Canvas opacity at this key, 0–1 (the site lerps it between keys) */
  opacity?: number;
  /** Where the subject falls horizontally in the frame: -1 left edge … 1 right edge */
  frame?: number;
  /** 0 the scan is whole, 1 it is scattered into points */
  scatter?: number;
  /** World point the key's text refers to (a line links them on the site) */
  mark?: Vec3Tuple;
}

export type KeyAnchor = "start" | "end";

/** KeyMeta field names, in the order neocore writes them. */
export const KEY_META_FIELDS = [
  "at",
  "anchor",
  "opacity",
  "scatter",
  "frame",
  "mark",
] as const satisfies readonly (keyof KeyMeta)[];

/**
 * A patch to a key's meta. A field set to `undefined` is removed from the key.
 */
export type KeyMetaPatch = { [K in keyof KeyMeta]?: KeyMeta[K] | undefined };

export interface ControlPoint extends KeyMeta {
  id: string;
  /** Camera position */
  cam: THREE.Vector3;
  /** Look-at target */
  look: THREE.Vector3;
}

/** Serializable form of a control point. */
export interface ControlPointData extends KeyMeta {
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
    patch: { cam?: THREE.Vector3; look?: THREE.Vector3 } & KeyMetaPatch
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

/** Copy the meta fields that are set, so absent fields stay absent in JSON. */
function pickMeta(source: KeyMeta): KeyMeta {
  const meta: KeyMeta = {};
  if (source.at !== undefined) meta.at = source.at;
  if (source.anchor !== undefined) meta.anchor = source.anchor;
  if (source.opacity !== undefined) meta.opacity = source.opacity;
  if (source.scatter !== undefined) meta.scatter = source.scatter;
  if (source.frame !== undefined) meta.frame = source.frame;
  if (source.mark !== undefined) meta.mark = [...source.mark];
  return meta;
}

/**
 * Sample a per-key number at t the way neocore-online does (`lerpKeys`):
 * piecewise linear, key i at t = i / (n - 1). `values` has one entry per key.
 */
export function lerpKeyValues(values: number[], t: number): number {
  const n = values.length - 1;
  if (n < 0) return 0;
  if (n === 0) return values[0];
  const x = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(x), n - 1);
  const f = x - i;
  return values[i] + (values[i + 1] - values[i]) * f;
}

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
    patch: { cam?: THREE.Vector3; look?: THREE.Vector3 } & KeyMetaPatch
  ): void {
    const point = controlPoints.find((p) => p.id === id);
    if (!point) return;
    if (patch.cam) point.cam.copy(patch.cam);
    if (patch.look) point.look.copy(patch.look);
    for (const field of KEY_META_FIELDS) {
      if (!(field in patch)) continue;
      const value = patch[field];
      if (value === undefined) {
        delete point[field];
      } else {
        Object.assign(point, { [field]: Array.isArray(value) ? [...value] : value });
      }
    }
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
      // mark is a world point too
      if (p.mark) p.mark = toTuple(fromTuple(p.mark).applyMatrix4(matrix));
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
        ...pickMeta(p),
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
        ...pickMeta(d),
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
