import {
  mergeImageSearchConfigUpdate,
  redactImageSearchConfig,
  imageSearchConfigFromEnv,
} from "@/lib/image-search-config";
import { hasAllowedOrigin } from "@/lib/same-origin";
import {
  readStoredImageSearchConfig,
  writeStoredImageSearchConfig,
} from "@/lib/server-image-search-config";

// Custom image search API settings. The built-in China-first engine chain is
// always available as the fallback. The API key is write-only: GET redacts it
// and a POST with a blank key keeps the stored one.

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const config = await readStoredImageSearchConfig();
  return Response.json(
    { config: redactImageSearchConfig(config), envConfigured: imageSearchConfigFromEnv() !== null },
    { headers: NO_STORE },
  );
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
      await writeStoredImageSearchConfig(null);
    } catch {
      return Response.json({ error: { message: "Could not clear the image search settings." } }, { status: 500 });
    }
    return Response.json({ config: null }, { headers: NO_STORE });
  }

  const stored = await readStoredImageSearchConfig();
  const { config, error } = mergeImageSearchConfigUpdate(body.config, stored);
  if (error || !config) {
    return Response.json({ error: { message: error ?? "Invalid image search settings." } }, { status: 400 });
  }

  try {
    await writeStoredImageSearchConfig(config);
  } catch {
    return Response.json({ error: { message: "Could not save the image search settings." } }, { status: 500 });
  }
  return Response.json({ config: redactImageSearchConfig(config) }, { headers: NO_STORE });
}
