/**
 * Local model library — browser client for the /api/models routes.
 */

import type { LocalModel } from "./models";

export async function fetchModels(): Promise<LocalModel[]> {
  try {
    const response = await fetch("/api/models", { cache: "no-store" });
    if (!response.ok) return [];
    const data = (await response.json()) as { models?: LocalModel[] };
    return data.models ?? [];
  } catch {
    // No local server (e.g. a static deployment): behave as an empty library.
    return [];
  }
}

export interface UploadResult {
  name: string;
  url: string;
}

/**
 * Copy a file into the local `models/` folder.
 * Uses XHR rather than fetch because fetch can't report upload progress.
 */
export function uploadModel(
  file: File,
  onProgress?: (fraction: number) => void
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/models/${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      let body: { name?: string; url?: string; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON response; handled below.
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.name && body.url) {
        resolve({ name: body.name, url: body.url });
      } else {
        reject(new Error(body.error ?? `Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed — is Railbird still running?"));
    xhr.send(file);
  });
}

export async function openModelsFolder(): Promise<boolean> {
  try {
    const response = await fetch("/api/models/open-folder", { method: "POST" });
    return response.ok;
  } catch {
    return false;
  }
}
