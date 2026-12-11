/**
 * Simple localStorage persistence for Railbird.
 *
 * Design principles:
 * - Typed keys prevent typos and enable autocomplete
 * - Versioned storage format, one version per key, with migrations
 * - Generic get/set with JSON serialization
 * - Fails gracefully (returns null on errors)
 *
 * To change a stored format: bump the key's version in CURRENT_VERSIONS and
 * add a step to its MIGRATIONS entry that upgrades the previous version.
 */

import * as THREE from "three";
import { DEFAULT_RAIL_FOV, type RailData } from "@/systems/camera-rail";

// Storage keys - extend this as needed
export type StorageKey = "railbird:splatUrl" | "railbird:cameraRail";

// Versioned wrapper for stored data
interface StorageEnvelope<T> {
  version: number;
  data: T;
}

/**
 * World space a stored rail is expressed in.
 * - "rig": the fitted content rig (see systems/content-rig.ts), shared with
 *   neocore-online. Everything saved since v2.
 * - "legacy": the content at the origin, rotated but unscaled and uncentred.
 *   Rails migrated from v1 are in this space until a model loads and the
 *   editor can convert them (it needs the model's bounding box to do so).
 */
export type RailSpace = "rig" | "legacy";

export interface StoredCameraRail {
  rail: RailData;
  space: RailSpace;
}

// Type mapping for each key
interface StorageSchema {
  "railbird:splatUrl": string;
  "railbird:cameraRail": StoredCameraRail;
}

const CURRENT_VERSIONS: Record<StorageKey, number> = {
  "railbird:splatUrl": 1,
  "railbird:cameraRail": 3,
};

/** Upgrade steps per key: MIGRATIONS[key][v] turns version v data into v + 1. */
const MIGRATIONS: Partial<
  Record<StorageKey, Record<number, (data: unknown) => unknown>>
> = {
  "railbird:cameraRail": {
    1: migrateCameraRailV1,
    2: migrateCameraRailV2,
  },
};

/** v1: an array of { id, position, quaternion } control points. */
interface CameraRailV1Point {
  id: string;
  position: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
}

/**
 * v1 → v2: position/quaternion points become cam/look keys.
 * The camera looks down its local -Z; the look target is placed along that
 * direction at the camera's distance from the origin — where v1's editor aimed
 * new points before they were rotated. Coordinates stay in the legacy space.
 */
function migrateCameraRailV1(data: unknown): StoredCameraRail {
  const points = (data as CameraRailV1Point[]).map((p) => {
    const cam = new THREE.Vector3(p.position.x, p.position.y, p.position.z);
    const q = new THREE.Quaternion(
      p.quaternion.x,
      p.quaternion.y,
      p.quaternion.z,
      p.quaternion.w
    );
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const distance = cam.length() || 1;
    const look = cam.clone().addScaledVector(forward, distance);
    return {
      id: p.id,
      cam: [cam.x, cam.y, cam.z] as [number, number, number],
      look: [look.x, look.y, look.z] as [number, number, number],
    };
  });
  return { rail: { fov: DEFAULT_RAIL_FOV, points }, space: "legacy" };
}

/**
 * v2 → v3: keys may carry neocore's optional per-key fields (`at`, `opacity`,
 * `frame`…, see KeyMeta). v2 keys have none, so the data is unchanged; the
 * bump stops an older Railbird from loading v3 rails and dropping the fields
 * on its next save.
 */
function migrateCameraRailV2(data: unknown): StoredCameraRail {
  return data as StoredCameraRail;
}

function migrate<K extends StorageKey>(
  key: K,
  envelope: StorageEnvelope<unknown>
): StorageSchema[K] | null {
  const target = CURRENT_VERSIONS[key];
  let { version, data } = envelope;
  while (version < target) {
    const step = MIGRATIONS[key]?.[version];
    if (!step) return null;
    data = step(data);
    version++;
  }
  // Data written by a newer Railbird: don't guess
  if (version !== target) return null;
  return data as StorageSchema[K];
}

/**
 * Get a value from localStorage, migrated to the current format.
 * Returns null if not found, unreadable, or on error.
 */
export function storageGet<K extends StorageKey>(
  key: K
): StorageSchema[K] | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const envelope: StorageEnvelope<unknown> = JSON.parse(raw);
    return migrate(key, envelope);
  } catch {
    return null;
  }
}

/**
 * Set a value in localStorage.
 * Returns true on success, false on error.
 */
export function storageSet<K extends StorageKey>(
  key: K,
  value: StorageSchema[K]
): boolean {
  if (typeof window === "undefined") return false;

  try {
    const envelope: StorageEnvelope<StorageSchema[K]> = {
      version: CURRENT_VERSIONS[key],
      data: value,
    };
    localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove a value from localStorage.
 */
export function storageRemove(key: StorageKey): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore errors
  }
}

/**
 * Check if a key exists in localStorage.
 */
export function storageHas(key: StorageKey): boolean {
  if (typeof window === "undefined") return false;

  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}
