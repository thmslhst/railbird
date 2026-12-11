/**
 * /api/models/<file name>
 *
 * GET — stream a model file from the local `models/` folder to the editor.
 * PUT — save an uploaded model into the `models/` folder (raw file body).
 *
 * Files are streamed in both directions so large splats (hundreds of MB)
 * never have to sit in memory.
 */

import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import {
  MODELS_DIR,
  ensureModelsDir,
  getAvailableFileName,
  partialUploadPath,
  resolveModelPath,
  sanitizeFileName,
} from "@/lib/models-server";
import { isSupportedModelFile, localModelUrl } from "@/lib/models";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ name: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { name } = await params;
  const filePath = resolveModelPath(name);
  if (!filePath) {
    return Response.json({ error: "Invalid model name" }, { status: 400 });
  }

  let size: number;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error("Not a file");
    size = stat.size;
  } catch {
    return Response.json({ error: "Model not found" }, { status: 404 });
  }

  const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
      // Files can be replaced in Finder under the same name: always re-read.
      "Cache-Control": "no-store",
    },
  });
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { name: requestedName } = await params;
  const name = sanitizeFileName(requestedName);

  if (!name || !isSupportedModelFile(name)) {
    return Response.json(
      { error: "This file type isn't supported" },
      { status: 400 }
    );
  }
  if (!request.body) {
    return Response.json({ error: "Empty upload" }, { status: 400 });
  }

  await ensureModelsDir();

  // Write to a hidden temp file first, then rename: a cancelled or failed
  // upload never leaves a broken model in the list.
  const tempPath = partialUploadPath(name);
  try {
    await pipeline(
      Readable.fromWeb(request.body as NodeWebReadableStream),
      createWriteStream(tempPath)
    );
    const finalName = await getAvailableFileName(name);
    await fs.rename(tempPath, path.join(MODELS_DIR, finalName));
    return Response.json({ name: finalName, url: localModelUrl(finalName) });
  } catch (error) {
    await fs.rm(tempPath, { force: true });
    console.error("[railbird] Model upload failed:", error);
    return Response.json({ error: "Could not save the model" }, { status: 500 });
  }
}
