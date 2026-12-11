/**
 * Export utilities for Railbird.
 *
 * The export format captures the "creative intent" - the camera rail,
 * scene reference, and future extensions (shaders, lighting).
 *
 * Design philosophy (from ARCHITECTURE.md):
 * - Export data, not implementation
 * - JSON configs remain valid across library upgrades
 * - Consumers can use @railbird/player or roll their own
 *
 * The `rail` object is shaped like neocore-online's `RAIL` constant
 * (`{ keys: [{ at, cam, look, opacity, … }], fov }`), and `toRailSnippet`
 * renders it as TypeScript ready to paste into `lib/splat-rail.ts`.
 * `parseRailSnippet` (lib/import.ts) reads that TypeScript back.
 */

import {
  RAIL_CURVE_TENSION,
  RAIL_CURVE_TYPE,
  type ControlPointData,
  type KeyAnchor,
  type RailData,
  type Vec3Tuple,
} from "@/systems/camera-rail";
import { CONTENT_NORM, CONTENT_ROTATION } from "@/systems/content-rig";

/**
 * One key of neocore's `RAIL.keys`. `at` and `opacity` are required there;
 * keys that don't set them get a placeholder (see `placeholderAt`) and 1.
 */
export interface RailKey {
  at: string;
  anchor?: KeyAnchor;
  cam: Vec3Tuple;
  look: Vec3Tuple;
  opacity: number;
  scatter?: number;
  frame?: number;
  mark?: Vec3Tuple;
}

/** Anchor written for a key that has none: `key-<n>`, 1-based. */
export function placeholderAt(index: number): string {
  return `key-${index + 1}`;
}

export function toRailKey(p: ControlPointData, index: number): RailKey {
  const key: RailKey = {
    at: p.at ?? placeholderAt(index),
    cam: p.cam,
    look: p.look,
    opacity: p.opacity ?? 1,
  };
  if (p.anchor !== undefined) key.anchor = p.anchor;
  if (p.scatter !== undefined) key.scatter = p.scatter;
  if (p.frame !== undefined) key.frame = p.frame;
  if (p.mark !== undefined) key.mark = p.mark;
  return key;
}

/**
 * The Railbird export format.
 * Designed for easy integration into scroll-driven websites.
 */
export interface RailbirdExport {
  version: string;
  scene: {
    url: string;
    /**
     * How the content is placed in world space; rail coordinates assume it.
     * Rotate by `rotation`, scale so the largest bounding-box dimension
     * equals `size`, centre the bounding box at the origin.
     */
    fit: {
      rotation: [number, number, number, number];
      size: number;
      center: "bounding-box";
    };
  };
  rail: {
    /** Key i is reached at t = i / (keys.length - 1) */
    keys: RailKey[];
    /** Vertical field of view, degrees */
    fov: number;
    interpolation: {
      type: "catmull-rom";
      curveType: typeof RAIL_CURVE_TYPE;
      tension: number;
      /** Cam and look each follow their own curve; the camera looks at look */
      mode: "cam-look";
    };
  };
}

/** 2.1: keys carry at/opacity (placeholders if unset) and neocore's optional fields */
export const EXPORT_VERSION = "2.1";

export interface CreateExportOptions {
  sceneUrl: string;
  rail: RailData;
}

/**
 * Create the export data structure from current state.
 */
export function createExport(options: CreateExportOptions): RailbirdExport {
  const { sceneUrl, rail } = options;
  const q = CONTENT_ROTATION;

  return {
    version: EXPORT_VERSION,
    scene: {
      url: sceneUrl,
      fit: {
        rotation: [q.x, q.y, q.z, q.w],
        size: CONTENT_NORM,
        center: "bounding-box",
      },
    },
    rail: {
      keys: rail.points.map(toRailKey),
      fov: rail.fov,
      interpolation: {
        type: "catmull-rom",
        curveType: RAIL_CURVE_TYPE,
        tension: RAIL_CURVE_TENSION,
        mode: "cam-look",
      },
    },
  };
}

/** Rounds to 3 decimals: a millimetre on a 10-unit scene, and readable. */
function formatNumber(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function formatVec(v: Vec3Tuple): string {
  return `[${v.map(formatNumber).join(", ")}]`;
}

/** Single-quoted, as neocore writes its strings. */
function formatString(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** One key on one line, fields in neocore's order; optional ones only if set. */
function formatKey(k: RailKey): string {
  const fields = [`at: ${formatString(k.at)}`];
  if (k.anchor !== undefined) fields.push(`anchor: ${formatString(k.anchor)}`);
  fields.push(`cam: ${formatVec(k.cam)}`, `look: ${formatVec(k.look)}`);
  fields.push(`opacity: ${formatNumber(k.opacity)}`);
  if (k.scatter !== undefined) fields.push(`scatter: ${formatNumber(k.scatter)}`);
  if (k.frame !== undefined) fields.push(`frame: ${formatNumber(k.frame)}`);
  if (k.mark !== undefined) fields.push(`mark: ${formatVec(k.mark)}`);
  return `{ ${fields.join(", ")} }`;
}

/**
 * Render the rail as neocore-online's `RAIL` constant.
 *
 * Keys write their own `at`, `opacity` and optional fields. A key without an
 * `at` gets the placeholder `key-<n>` (from createExport); rename those to the
 * site's section ids after pasting — a key whose element is missing is
 * skipped by the site.
 */
export function toRailSnippet(exportData: RailbirdExport): string {
  const { keys, fov } = exportData.rail;
  const lines = keys.map((k) => `    ${formatKey(k)},`);
  const hasPlaceholders = keys.some((k, i) => k.at === placeholderAt(i));
  return [
    hasPlaceholders
      ? `/* Exported from Railbird — ${exportData.scene.url}\n   Rename each \`at: 'key-<n>'\` to the id of the element that holds the key. */`
      : `/* Exported from Railbird — ${exportData.scene.url} */`,
    `const RAIL: { keys: Key[]; fov: number } = {`,
    `  keys: [`,
    ...lines,
    `  ],`,
    `  fov: ${formatNumber(fov)},`,
    `}`,
    ``,
  ].join("\n");
}

/**
 * Download the export as a JSON file.
 */
export function downloadExport(
  exportData: RailbirdExport,
  filename = "railbird-rail.json"
): void {
  const json = JSON.stringify(exportData, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
