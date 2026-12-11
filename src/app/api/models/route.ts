/**
 * GET /api/models — list the model files in the local `models/` folder.
 */

import { listModels } from "@/lib/models-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const models = await listModels();
  return Response.json({ models });
}
