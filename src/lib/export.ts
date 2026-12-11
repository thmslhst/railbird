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
 * (`{ keys: [{ cam, look }], fov }`), and `toRailSnippet` renders it as
 * TypeScript ready to paste into `lib/splat-rail.ts`.
 */

import {
  RAIL_CURVE_TENSION,
  RAIL_CURVE_TYPE,
  type RailData,
  type Vec3Tuple,
} from "@/systems/camera-rail";
import { CONTENT_NORM, CONTENT_ROTATION } from "@/systems/content-rig";

export interface RailKey {
  cam: Vec3Tuple;
  look: Vec3Tuple;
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

export const EXPORT_VERSION = "2.0";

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
      keys: rail.points.map((p) => ({ cam: p.cam, look: p.look })),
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

/**
 * Render the rail as neocore-online's `RAIL` constant.
 *
 * neocore keys also carry `at` (the id of the DOM element the key is pinned
 * to) and `opacity`; Railbird knows neither, so each key gets a placeholder
 * anchor `key-<n>` and full opacity. Rename the anchors to the site's section
 * ids after pasting — a key whose element is missing is skipped by the site.
 */
export function toRailSnippet(exportData: RailbirdExport): string {
  const { keys, fov } = exportData.rail;
  const lines = keys.map(
    (k, i) =>
      `    { at: 'key-${i + 1}', cam: ${formatVec(k.cam)}, look: ${formatVec(k.look)}, opacity: 1 },`
  );
  return [
    `/* Exported from Railbird — ${exportData.scene.url}`,
    `   Rename each \`at\` to the id of the element that holds the key. */`,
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
