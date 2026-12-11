"use client";

/**
 * ModelDropZone — lets users drop model files anywhere on the page.
 * Shows a full-screen hint while files are dragged over the window.
 */

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { SUPPORTED_MODEL_EXTENSIONS } from "@/lib/models";

interface ModelDropZoneProps {
  onDropFiles: (files: File[]) => void;
}

function isFileDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

export function ModelDropZone({ onDropFiles }: ModelDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    // dragenter/dragleave fire for every child element; count them so the
    // overlay doesn't flicker as the pointer moves across the page.
    let depth = 0;

    function onDragEnter(event: DragEvent) {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      depth++;
      setIsDragging(true);
    }
    function onDragOver(event: DragEvent) {
      if (!isFileDrag(event)) return;
      event.preventDefault(); // required to allow dropping
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }
    function onDragLeave(event: DragEvent) {
      if (!isFileDrag(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setIsDragging(false);
    }
    function onDrop(event: DragEvent) {
      if (!isFileDrag(event)) return;
      event.preventDefault(); // stop the browser from opening the file
      depth = 0;
      setIsDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) onDropFiles(files);
    }

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [onDropFiles]);

  if (!isDragging) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-primary/60 px-12 py-10 text-center">
        <Upload className="size-8 text-primary" />
        <p className="text-sm font-medium">Drop to add this model</p>
        <p className="text-xs text-muted-foreground">
          It will be copied into the models folder.
          <br />
          {SUPPORTED_MODEL_EXTENSIONS.map((ext) => `.${ext}`).join("  ")}
        </p>
      </div>
    </div>
  );
}
