/**
 * Local model library — file system access (server only).
 *
 * The `models/` folder at the project root is the single source of truth:
 * anything dropped there (through the editor or with Finder / Explorer)
 * shows up in the model list. Nothing is hosted anywhere.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { isSupportedModelFile, localModelUrl, type LocalModel } from "./models";

export const MODELS_DIR = path.join(process.cwd(), "models");

/** Prefix for in-progress uploads, so half-copied files never show up in the list. */
const PARTIAL_PREFIX = ".uploading-";

export async function ensureModelsDir(): Promise<void> {
  await fs.mkdir(MODELS_DIR, { recursive: true });
}

export async function listModels(): Promise<LocalModel[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(MODELS_DIR);
  } catch {
    return [];
  }

  const models: LocalModel[] = [];
  for (const name of entries) {
    if (name.startsWith(".") || !isSupportedModelFile(name)) continue;
    try {
      const stat = await fs.stat(path.join(MODELS_DIR, name));
      if (!stat.isFile()) continue;
      models.push({
        name,
        size: stat.size,
        modifiedAt: stat.mtimeMs,
        url: localModelUrl(name),
      });
    } catch {
      // File vanished between readdir and stat — skip it.
    }
  }

  return models.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}

/**
 * Validate a file name coming from a request and return its absolute path.
 * Rejects anything that could escape the models folder or isn't a model.
 */
export function resolveModelPath(name: string): string | null {
  const clean = sanitizeFileName(name);
  if (!clean || clean !== name || !isSupportedModelFile(clean)) return null;
  return path.join(MODELS_DIR, clean);
}

/** Strip path parts and characters that are awkward in file names. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base
    .replace(/[\u0000-\u001f<>:"|?*]/g, "")
    .trim()
    .replace(/^\.+/, "");
}

/**
 * Pick a file name that doesn't exist yet: "model.sog" → "model (2).sog".
 * Uploads never overwrite an existing model.
 */
export async function getAvailableFileName(name: string): Promise<string> {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? name : `${stem} (${i})${ext}`;
    try {
      await fs.access(path.join(MODELS_DIR, candidate));
    } catch {
      return candidate;
    }
  }
}

export function partialUploadPath(name: string): string {
  return path.join(MODELS_DIR, `${PARTIAL_PREFIX}${Date.now()}-${name}`);
}
