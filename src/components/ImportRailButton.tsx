"use client";

/**
 * "Import RAIL": paste neocore-online's `RAIL` constant (or a Copy RAIL
 * snippet) to replace the current rail. The text is parsed, never evaluated.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { parseRailSnippet, RailImportError } from "@/lib/import";
import type { RailData } from "@/systems/camera-rail";

interface ImportRailButtonProps {
  onImport: (data: RailData) => void;
}

export function ImportRailButton({ onImport }: ImportRailButtonProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setError(null);
  };

  const handleImport = () => {
    let data: RailData;
    try {
      data = parseRailSnippet(text);
    } catch (e) {
      setError(e instanceof RailImportError ? e.message : "Could not read this RAIL.");
      return;
    }
    onImport(data);
    setText("");
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="secondary" title="Replace the rail with a pasted RAIL constant">
          Import RAIL
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import RAIL</DialogTitle>
          <DialogDescription>
            Paste the <code>RAIL</code> constant from neocore-online&apos;s{" "}
            <code>lib/splat-rail.ts</code>, or a Copy RAIL snippet. It replaces the current rail.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder={"const RAIL: { keys: Key[]; fov: number } = {\n  keys: [\n    { at: 'hero', cam: [0, 3.4, 13], look: [0.2, 2.5, 0], opacity: 1 },\n  ],\n  fov: 50,\n}"}
          spellCheck={false}
          aria-invalid={error !== null}
          className="font-mono text-xs h-72 [field-sizing:fixed] resize-none whitespace-pre overflow-auto"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button onClick={handleImport} disabled={text.trim() === ""}>
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
