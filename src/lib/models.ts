/**
 * Local model library — shared helpers (safe for client and server).
 *
 * Models live as plain files in the project's `models/` folder. The editor
 * refers to a local model by URL (`/api/models/<file name>`), so the rest of
 * the app keeps treating content as "a URL to load" and stays format-agnostic.
 */

/** File extensions the scene loader can read (Spark.js splat formats). */
export const SUPPORTED_MODEL_EXTENSIONS = [
  "sog",
  "spz",
  "splat",
  "ksplat",
  "ply",
] as const;

/** A model file found in the local `models/` folder. */
export interface LocalModel {
  /** File name, e.g. "splat_web_final.sog" */
  name: string;
  /** Size in bytes */
  size: number;
  /** Last modification time (ms since epoch) */
  modifiedAt: number;
  /** URL the editor loads it from */
  url: string;
}

const LOCAL_MODEL_URL_PREFIX = "/api/models/";

export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

export function isSupportedModelFile(fileName: string): boolean {
  return (SUPPORTED_MODEL_EXTENSIONS as readonly string[]).includes(
    getExtension(fileName)
  );
}

export function localModelUrl(name: string): string {
  return LOCAL_MODEL_URL_PREFIX + encodeURIComponent(name);
}

/** Returns the file name if `url` points at a local model, otherwise null. */
export function localModelNameFromUrl(url: string): string | null {
  if (!url.startsWith(LOCAL_MODEL_URL_PREFIX)) return null;
  try {
    return decodeURIComponent(url.slice(LOCAL_MODEL_URL_PREFIX.length));
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export const SUPPORTED_MODEL_ACCEPT = SUPPORTED_MODEL_EXTENSIONS.map(
  (ext) => `.${ext}`
).join(",");
