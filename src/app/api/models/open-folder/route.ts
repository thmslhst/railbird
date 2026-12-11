/**
 * POST /api/models/open-folder — reveal the `models/` folder in Finder /
 * Explorer, so non-technical users never have to hunt for it.
 *
 * Only ever opens this one fixed folder; it takes no input.
 */

import { spawn } from "node:child_process";
import { MODELS_DIR, ensureModelsDir } from "@/lib/models-server";

export const dynamic = "force-dynamic";

function openCommand(): string {
  switch (process.platform) {
    case "darwin":
      return "open";
    case "win32":
      return "explorer";
    default:
      return "xdg-open";
  }
}

export async function POST() {
  await ensureModelsDir();
  try {
    const child = spawn(openCommand(), [MODELS_DIR], {
      detached: true,
      stdio: "ignore",
    });
    child.on("error", (error) => {
      console.error("[railbird] Could not open models folder:", error);
    });
    child.unref();
    return Response.json({ ok: true, path: MODELS_DIR });
  } catch {
    return Response.json(
      { ok: false, path: MODELS_DIR, error: "Could not open the folder" },
      { status: 500 }
    );
  }
}
