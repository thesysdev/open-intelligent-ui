import {
  anthropicUrl,
  isHttpUrl,
  isModelProtocol,
  normalizeBaseUrl,
  openaiBaseUrl,
  type ModelProtocol,
} from "@/lib/model-config";
import { hasAllowedOrigin } from "@/lib/same-origin";
import { readStoredModelConfig } from "@/lib/server-model-config";

// Lists the models an endpoint serves, for the picker in Settings. The browser
// sends the Base URL and API key it is about to use, and the server asks the
// provider's /models endpoint, so the browser is not stopped by CORS.

export const maxDuration = 30;

const MAX_BODY_BYTES = 16_000;

function upstreamMessage(text: string): string {
  try {
    const data = JSON.parse(text) as { error?: { message?: unknown } | string; message?: unknown };
    const message = typeof data.error === "string" ? data.error : data.error?.message ?? data.message;
    if (typeof message === "string" && message) return message;
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return text.trim().slice(0, 300);
}

async function fetchModelIdsWithHeaders(url: string, headers: Record<string, string>): Promise<string[]> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  const text = await response.text();
  if (!response.ok) {
    const message = upstreamMessage(text) || `The endpoint returned ${response.status}.`;
    throw Object.assign(new Error(message), { status: response.status });
  }

  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    throw new Error("The endpoint did not return JSON.");
  }

  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const rows: unknown[] = Array.isArray(data)
    ? data
    : Array.isArray(record.data)
      ? record.data
      : Array.isArray(record.models)
        ? record.models
        : [];

  const ids = rows.flatMap((row): string[] => {
    if (typeof row === "string") return [row];
    if (row && typeof row === "object") {
      const { id, name } = row as { id?: unknown; name?: unknown };
      const value = typeof id === "string" ? id : typeof name === "string" ? name : null;
      return value ? [value] : [];
    }
    return [];
  });

  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

/** Origin-only /models first (e.g. https://api.deepseek.com/anthropic → https://api.deepseek.com/models). */
function modelListUrls(protocol: ModelProtocol, baseUrl: string): string[] {
  const urls: string[] = [];
  try {
    urls.push(`${new URL(baseUrl).origin}/models`);
  } catch {
    // Invalid URL is rejected before this runs.
  }
  const fallback =
    protocol === "anthropic"
      ? `${anthropicUrl(baseUrl, "models")}?limit=1000`
      : `${openaiBaseUrl(baseUrl)}/models`;
  if (!urls.includes(fallback)) urls.push(fallback);
  return urls;
}

async function fetchModelIds(protocol: ModelProtocol, baseUrl: string, apiKey: string): Promise<string[]> {
  const anthropic = protocol === "anthropic";
  const authVariants: Record<string, string>[] = anthropic
    ? [
        { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        { Authorization: `Bearer ${apiKey}` },
      ]
    : [
        { Authorization: `Bearer ${apiKey}` },
        { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      ];

  let lastError: unknown;
  for (const url of modelListUrls(protocol, baseUrl)) {
    for (const headers of authVariants) {
      try {
        return await fetchModelIdsWithHeaders(url, headers);
      } catch (err) {
        lastError = err;
        const status = (err as { status?: number }).status;
        // Only try another auth style on auth errors; other failures move to the next URL.
        if (status !== 401 && status !== 403) break;
      }
    }
  }
  throw lastError ?? new Error("Could not fetch the model list.");
}

export async function POST(req: Request) {
  if (!hasAllowedOrigin(req)) return Response.json({ error: { message: "Not allowed." } }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ error: { message: "expected application/json" } }, { status: 415 });
  }
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return Response.json({ error: { message: "request body too large" } }, { status: 413 });
  }

  let body: { protocol?: unknown; baseUrl?: unknown; apiKey?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return Response.json({ error: { message: "expected JSON" } }, { status: 400 });
  }

  if (!isModelProtocol(body.protocol)) {
    return Response.json({ error: { message: "Unsupported protocol." } }, { status: 400 });
  }
  const baseUrl = typeof body.baseUrl === "string" ? normalizeBaseUrl(body.baseUrl) : "";
  if (!baseUrl || !isHttpUrl(baseUrl)) {
    return Response.json({ error: { message: "Base URL must start with http:// or https://." } }, { status: 400 });
  }
  // The Settings form never receives the server-stored key; fall back to it
  // when the request did not carry a freshly typed key.
  const apiKey =
    (typeof body.apiKey === "string" ? body.apiKey.trim() : "") ||
    (await readStoredModelConfig())?.apiKey ||
    "";
  if (!apiKey) {
    return Response.json({ error: { message: "API key is required." } }, { status: 400 });
  }

  try {
    const models = await fetchModelIds(body.protocol, baseUrl, apiKey);
    return Response.json({ models });
  } catch (err) {
    const e = err as { name?: string; message?: string; status?: number };
    const timedOut = e.name === "TimeoutError" || e.name === "AbortError";
    const status = typeof e.status === "number" ? e.status : null;
    let code = "requestFailed";
    if (timedOut) code = "timeout";
    else if (status === 401 || status === 403) code = "auth";
    else if (status === 404 || status === 405) code = "notFound";
    else if (status === 429) code = "rateLimit";
    const message = timedOut
      ? "Timed out fetching the model list."
      : e.message || "Could not fetch the model list.";
    return Response.json({ error: { message, code, status } }, { status: 502 });
  }
}
