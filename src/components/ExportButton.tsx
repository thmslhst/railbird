"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createExport, downloadExport, toRailSnippet } from "@/lib/export";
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
  const [copied, setCopied] = useState(false);
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    },
    []
  );

  const buildExport = () => {
    const data = rail.toJSON();
    if (data.points.length === 0 || !splatUrl) return null;
    const sceneUrl = exportSceneUrl(splatUrl);
    return { sceneUrl, exportData: createExport({ sceneUrl, rail: data }) };
  };

  const handleExport = () => {
    const built = buildExport();
    if (!built) return;
    downloadExport(built.exportData, exportFileName(built.sceneUrl));
  };

  // neocore-online's RAIL constant, ready to paste into lib/splat-rail.ts
  const handleCopyRail = async () => {
    const built = buildExport();
    if (!built) return;
    try {
      await navigator.clipboard.writeText(toRailSnippet(built.exportData));
    } catch (error) {
      console.error("[railbird] Could not copy the RAIL snippet:", error);
      return;
    }
    setCopied(true);
    if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    copiedTimeoutRef.current = setTimeout(() => setCopied(false), 1500);
  };

  const disabled = rail.controlPoints.length === 0 || !splatUrl;

  return (
    <>
      <Button
        variant="secondary"
        onClick={handleCopyRail}
        disabled={disabled}
        title="Copy the rail as neocore's RAIL constant"
      >
        {copied ? "Copied" : "Copy RAIL"}
      </Button>
      <Button onClick={handleExport} disabled={disabled} className="gap-2">
        Export
      </Button>
    </>
  );
}
