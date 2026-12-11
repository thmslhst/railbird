"use client";

/**
 * RailEditor - UI component for displaying camera rail control points.
 * Shows a list of control points with selection and deletion, and the
 * selected key's neocore fields (at, anchor, opacity, frame, scatter).
 * Edits are reported through callbacks; the rail itself is never touched here.
 */

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { placeholderAt } from "@/lib/export";
import type { ControlPoint, KeyAnchor, KeyMetaPatch } from "@/systems/camera-rail";

export type EditorMode = "select" | "create";

interface RailEditorProps {
  controlPoints: ControlPoint[];
  selectedPointId: string | null;
  onSelectPoint: (id: string | null) => void;
  onDeletePoint: (id: string) => void;
  onUpdatePointMeta: (id: string, patch: KeyMetaPatch) => void;
}

export function RailEditor({
  controlPoints,
  selectedPointId,
  onSelectPoint,
  onDeletePoint,
  onUpdatePointMeta,
}: RailEditorProps) {
  const selectedIndex = controlPoints.findIndex((p) => p.id === selectedPointId);
  const selectedPoint = selectedIndex === -1 ? null : controlPoints[selectedIndex];

  return (
    <Card className="bg-background/95 py-4 gap-4">
      <CardHeader className="pb-0">
        <CardTitle className="text-sm">Camera Rail</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {/* Control points list */}
        <div className="space-y-1">
          <div className="text-xs font-medium text-muted-foreground">
            Points ({controlPoints.length})
          </div>
          {controlPoints.length === 0 ? (
            <p className="text-xs text-muted-foreground/60 italic">
              No points yet
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto scrollbar-hide space-y-1">
              {controlPoints.map((point, index) => (
                <div
                  key={point.id}
                  className={`
                    flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs
                    cursor-pointer transition-colors
                    ${
                      selectedPointId === point.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/50 hover:bg-muted"
                    }
                  `}
                  onClick={() =>
                    onSelectPoint(selectedPointId === point.id ? null : point.id)
                  }
                >
                  <span className="font-mono truncate">
                    {index + 1}.{" "}
                    {point.at ?? (
                      <>
                        ({point.cam.x.toFixed(1)}, {point.cam.y.toFixed(1)},{" "}
                        {point.cam.z.toFixed(1)})
                      </>
                    )}
                    {point.anchor && (
                      <span className="opacity-60"> · {point.anchor}</span>
                    )}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePoint(point.id);
                    }}
                    className={
                      selectedPointId === point.id
                        ? "hover:bg-primary-foreground/20"
                        : "hover:bg-destructive/20"
                    }
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedPoint && (
          <KeyFields
            point={selectedPoint}
            index={selectedIndex}
            onChange={(patch) => onUpdatePointMeta(selectedPoint.id, patch)}
          />
        )}
      </CardContent>
    </Card>
  );
}

interface KeyFieldsProps {
  point: ControlPoint;
  index: number;
  onChange: (patch: KeyMetaPatch) => void;
}

/**
 * neocore-online's per-key fields for the selected key. Empty means unset:
 * the export then writes neocore's default (placeholder `at`, opacity 1) or
 * leaves the field out.
 */
function KeyFields({ point, index, onChange }: KeyFieldsProps) {
  // Inputs are uncontrolled and keyed by point, so typing "0." or "-" isn't
  // fought by re-renders; a value is committed whenever it parses.
  const numberField = (
    field: "opacity" | "frame" | "scatter",
    label: string,
    placeholder: string,
    hint: string,
    step: number
  ) => (
    <label className="grid grid-cols-[4rem_1fr] items-center gap-2" title={hint}>
      <span className="text-muted-foreground">{label}</span>
      <Input
        key={`${point.id}:${field}`}
        type="number"
        step={step}
        defaultValue={point[field] ?? ""}
        placeholder={placeholder}
        className="h-7 text-xs font-mono"
        onChange={(e) => {
          const raw = e.target.value.trim();
          if (raw === "") return onChange({ [field]: undefined });
          const value = Number(raw);
          if (Number.isFinite(value)) onChange({ [field]: value });
        }}
      />
    </label>
  );

  const anchors: (KeyAnchor | undefined)[] = [undefined, "start", "end"];

  return (
    <div className="space-y-1.5 border-t pt-3 text-xs">
      <div className="font-medium text-muted-foreground">Key {index + 1}</div>
      <label
        className="grid grid-cols-[4rem_1fr] items-center gap-2"
        title="id of the site element the key is pinned to"
      >
        <span className="text-muted-foreground">at</span>
        <Input
          key={`${point.id}:at`}
          defaultValue={point.at ?? ""}
          placeholder={placeholderAt(index)}
          className="h-7 text-xs font-mono"
          onChange={(e) => {
            const value = e.target.value.trim();
            onChange({ at: value === "" ? undefined : value });
          }}
        />
      </label>
      <div
        className="grid grid-cols-[4rem_1fr] items-center gap-2"
        title="Reach the key when the element is centred (none), or when its top (start) / bottom (end) meets the viewport edge"
      >
        <span className="text-muted-foreground">anchor</span>
        <div className="flex gap-1">
          {anchors.map((anchor) => (
            <Button
              key={anchor ?? "none"}
              variant={point.anchor === anchor ? "default" : "outline"}
              size="xs"
              className="flex-1"
              onClick={() => onChange({ anchor })}
            >
              {anchor ?? "none"}
            </Button>
          ))}
        </div>
      </div>
      {numberField("opacity", "opacity", "1", "Canvas opacity at this key, 0–1", 0.01)}
      {numberField("frame", "frame", "0", "Where the subject sits in the frame: -1 left … 1 right", 0.05)}
      {numberField("scatter", "scatter", "0", "0 whole scan … 1 scattered into points", 0.05)}
      {point.mark && (
        <div
          className="grid grid-cols-[4rem_1fr] items-center gap-2"
          title="World point the key's text refers to"
        >
          <span className="text-muted-foreground">mark</span>
          <span className="flex items-center justify-between gap-1 font-mono">
            [{point.mark.map((n) => Math.round(n * 1000) / 1000).join(", ")}]
            <Button variant="ghost" size="xs" onClick={() => onChange({ mark: undefined })}>
              Clear
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
