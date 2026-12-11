"use client";

/**
 * ModelPicker — choose which model the camera rail flies through.
 *
 * Lists the files in the local `models/` folder, lets users add new ones
 * (button or drag-and-drop anywhere on the page), and keeps the older
 * "load from URL" option tucked away for hosted files.
 */

import { useCallback, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  SUPPORTED_MODEL_ACCEPT,
  SUPPORTED_MODEL_EXTENSIONS,
  formatFileSize,
  localModelNameFromUrl,
  type LocalModel,
} from "@/lib/models";
import type { UploadState } from "@/hooks/useModelLibrary";
import type { ContentLoadState } from "@/components/EditorView";

interface ModelPickerProps {
  models: LocalModel[] | null;
  currentUrl: string | null;
  loadState: ContentLoadState;
  upload: UploadState | null;
  uploadError: string | null;
  /** Explains an automatic model switch (e.g. a hosted link stopped working) */
  notice: string | null;
  onSelectUrl: (url: string) => void;
  onAddFiles: (files: File[]) => void;
  onOpenFolder: () => void;
}

export function ModelPicker({
  models,
  currentUrl,
  loadState,
  upload,
  uploadError,
  notice,
  onSelectUrl,
  onAddFiles,
  onOpenFolder,
}: ModelPickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [urlInputValue, setUrlInputValue] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isCheckingUrl, setIsCheckingUrl] = useState(false);

  const isRemote = currentUrl !== null && localModelNameFromUrl(currentUrl) === null;

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = ""; // allow picking the same file again
      if (files.length > 0) onAddFiles(files);
    },
    [onAddFiles]
  );

  const handleUrlSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = urlInputValue.trim();
      if (!trimmed) return;

      setUrlError(null);
      setIsCheckingUrl(true);
      try {
        const response = await fetch(trimmed, { method: "HEAD" });
        if (!response.ok) {
          setUrlError(`Failed to load: ${response.status} ${response.statusText}`);
          return;
        }
        onSelectUrl(trimmed);
        setUrlInputValue("");
      } catch {
        setUrlError("Failed to fetch URL");
      } finally {
        setIsCheckingUrl(false);
      }
    },
    [urlInputValue, onSelectUrl]
  );

  return (
    <Card className="bg-background/90 backdrop-blur-sm py-4 gap-3">
      <CardHeader className="pb-0 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Model</CardTitle>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onOpenFolder}
          title="Open the models folder"
        >
          <FolderOpen />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Local models */}
        {models === null ? (
          <p className="text-xs text-muted-foreground">Looking for models…</p>
        ) : models.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No models yet. Drop a file anywhere on this page, or click{" "}
            <span className="font-medium text-foreground">Add model</span>.
          </p>
        ) : (
          <ul className="max-h-48 overflow-y-auto -mx-1 space-y-0.5">
            {models.map((model) => {
              const isActive = model.url === currentUrl;
              return (
                <li key={model.name}>
                  <button
                    type="button"
                    onClick={() => onSelectUrl(model.url)}
                    title={model.name}
                    className={cn(
                      "w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                      isActive
                        ? "bg-primary/10 text-foreground"
                        : "hover:bg-accent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span className="size-3 shrink-0">
                      {isActive && <Check className="size-3" />}
                    </span>
                    <span className="truncate flex-1">{model.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground/70">
                      {formatFileSize(model.size)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Status line: copying / loading / errors */}
        {upload ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground truncate">
              Adding {upload.fileName}… {Math.round(upload.progress * 100)}%
            </p>
            <div className="h-1 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${upload.progress * 100}%` }}
              />
            </div>
          </div>
        ) : loadState.status === "loading" ? (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Loader2 className="size-3 animate-spin" />
            Loading model…
          </p>
        ) : null}
        {notice && !uploadError && loadState.status !== "error" && (
          <p className="text-xs text-amber-500 flex gap-1.5">
            <AlertCircle className="size-3 shrink-0 mt-0.5" />
            <span className="break-all">{notice}</span>
          </p>
        )}
        {(uploadError || loadState.status === "error") && (
          <p className="text-xs text-destructive flex gap-1.5">
            <AlertCircle className="size-3 shrink-0 mt-0.5" />
            <span>
              {uploadError ??
                "This model couldn't be opened. The file may be damaged or in an unsupported format."}
            </span>
          </p>
        )}

        {/* Actions */}
        <div className="flex gap-2">
          <Button
            size="xs"
            onClick={() => fileInputRef.current?.click()}
            disabled={upload !== null}
          >
            <Plus />
            Add model
          </Button>
          <Button size="xs" variant="outline" onClick={onOpenFolder}>
            <FolderOpen />
            Open folder
          </Button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept={SUPPORTED_MODEL_ACCEPT}
          multiple
          hidden
          onChange={handleFileInput}
        />
        <p className="text-[11px] text-muted-foreground/70">
          {SUPPORTED_MODEL_EXTENSIONS.map((ext) => `.${ext}`).join("  ")}
        </p>

        {/* Hosted model (advanced) */}
        <div className="border-t pt-2">
          <button
            type="button"
            onClick={() => setShowUrlForm((v) => !v)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronRight
              className={cn("size-3 transition-transform", showUrlForm && "rotate-90")}
            />
            <Link2 className="size-3" />
            Load from URL
            {isRemote && <span className="ml-1 text-foreground">(in use)</span>}
          </button>
          {showUrlForm && (
            <form onSubmit={handleUrlSubmit} className="space-y-2 mt-2">
              <Input
                type="url"
                placeholder="https://example.com/model.spz"
                value={urlInputValue}
                onChange={(e) => setUrlInputValue(e.target.value)}
                className="text-xs placeholder:text-xs"
              />
              {urlError && <p className="text-xs text-destructive">{urlError}</p>}
              <Button
                type="submit"
                size="xs"
                variant="outline"
                disabled={!urlInputValue.trim() || isCheckingUrl}
              >
                {isCheckingUrl ? "Checking…" : "Load"}
              </Button>
            </form>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
