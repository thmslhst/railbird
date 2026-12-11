"use client";

/**
 * useModelLibrary — keeps the list of local models in sync with the
 * `models/` folder and handles copying new files into it.
 *
 * The list refreshes whenever the window regains focus, so files added
 * through Finder / Explorer appear as soon as the user switches back.
 */

import { useCallback, useEffect, useState } from "react";
import { isSupportedModelFile, type LocalModel } from "@/lib/models";
import { fetchModels, uploadModel, type UploadResult } from "@/lib/model-library";

export interface UploadState {
  fileName: string;
  progress: number;
}

export interface ModelLibrary {
  /** null until the first listing has loaded */
  models: LocalModel[] | null;
  upload: UploadState | null;
  uploadError: string | null;
  refresh: () => Promise<void>;
  /** Copy files into the models folder. Resolves with the last saved model. */
  addFiles: (files: File[]) => Promise<UploadResult | null>;
}

export function useModelLibrary(): ModelLibrary {
  const [models, setModels] = useState<LocalModel[] | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setModels(await fetchModels());
  }, []);

  useEffect(() => {
    // Initial load; setState happens after the fetch resolves.
    let cancelled = false;
    fetchModels().then((list) => {
      if (!cancelled) setModels(list);
    });

    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const addFiles = useCallback(
    async (files: File[]) => {
      setUploadError(null);

      const supported = files.filter((f) => isSupportedModelFile(f.name));
      const skipped = files.filter((f) => !isSupportedModelFile(f.name));
      if (supported.length === 0) {
        setUploadError(
          skipped.length > 0
            ? `"${skipped[0].name}" isn't a supported model file.`
            : "No file selected."
        );
        return null;
      }

      let last: UploadResult | null = null;
      for (const file of supported) {
        setUpload({ fileName: file.name, progress: 0 });
        try {
          last = await uploadModel(file, (progress) =>
            setUpload({ fileName: file.name, progress })
          );
        } catch (error) {
          setUploadError(
            `Couldn't add "${file.name}": ${error instanceof Error ? error.message : "unknown error"}`
          );
        }
      }
      setUpload(null);

      if (skipped.length > 0) {
        setUploadError(`Skipped unsupported file: ${skipped.map((f) => f.name).join(", ")}`);
      }

      await refresh();
      return last;
    },
    [refresh]
  );

  return { models, upload, uploadError, refresh, addFiles };
}
