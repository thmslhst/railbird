"use client";

import { Button } from "@/components/ui/button";
import { createExport, downloadExport } from "@/lib/export";
import { localModelNameFromUrl } from "@/lib/models";
import type { CameraRailSystem } from "@/systems/camera-rail";

interface ExportButtonProps {
  rail: CameraRailSystem;
  splatUrl: string | null;
}

/**
 * Scene reference written into the export:
 * - local models → just the file name; the site decides where it hosts it
 *   (a localhost URL would be useless outside this machine)
 * - hosted models → absolute URL so the export is usable anywhere
 */
function exportSceneUrl(splatUrl: string): string {
  return localModelNameFromUrl(splatUrl) ?? new URL(splatUrl, window.location.origin).href;
}

function exportFileName(sceneUrl: string): string {
  const base = sceneUrl.split(/[?#]/)[0].split("/").pop() ?? "";
  const stem = base.replace(/\.[^.]+$/, "");
  return stem ? `${stem}-rail.json` : "railbird-rail.json";
}

export function ExportButton({ rail, splatUrl }: ExportButtonProps) {
  const handleExport = () => {
    const controlPoints = rail.toJSON();

    if (controlPoints.length === 0 || !splatUrl) {
      return;
    }

    const sceneUrl = exportSceneUrl(splatUrl);
    const exportData = createExport({ sceneUrl, controlPoints });
    downloadExport(exportData, exportFileName(sceneUrl));
  };

  const hasPoints = rail.controlPoints.length > 0;

  return (
    <Button
      onClick={handleExport}
      disabled={!hasPoints || !splatUrl}
      className="gap-2"
    >
      Export
    </Button>
  );
}
