import { redactModelConfig, resolveModelConfigUpdate } from "@/lib/model-config";
import { hasAllowedOrigin } from "@/lib/same-origin";
import { readStoredModelConfig, writeStoredModelConfig } from "@/lib/server-model-config";

// Server-side persistence for the model endpoint chosen in Settings. Stored
// outside the browser so it survives restarts and applies to every browser.
// The API key is write-only: GET never returns it, and a POST with a blank key
// preserves the one already stored.

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const config = await readStoredModelConfig();
  return Response.json({ config: redactModelConfig(config) }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  if (!hasAllowedOrigin(req)) {
    return Response.json({ error: { message: "Not allowed." } }, { status: 403 });
  }
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ error: { message: "expected application/json" } }, { status: 415 });
  }

  let body: { config?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: { message: "expected JSON" } }, { status: 400 });
  }

  if (body.config === null) {
    try {
      await writeStoredModelConfig(null);
    } catch {
      return Response.json({ error: { message: "Could not clear the model settings." } }, { status: 500 });
    }
    return Response.json({ config: null }, { headers: NO_STORE });
  }

  const stored = await readStoredModelConfig();
  const { config, error } = resolveModelConfigUpdate(body.config, stored);
  if (error || !config) {
    return Response.json({ error: { message: error ?? "Invalid model settings." } }, { status: 400 });
  }

  try {
    await writeStoredModelConfig(config);
  } catch {
    return Response.json({ error: { message: "Could not save the model settings." } }, { status: 500 });
  }
  return Response.json({ config: redactModelConfig(config) }, { headers: NO_STORE });
}
