// Optional custom image search API, configured in Settings or through .env.
// When unset, the app uses its built-in engine chain (China engines first,
// then Wikipedia / Wikimedia).

export interface ImageSearchApiConfig {
  /** URL template. Supports {query}, {key} and {limit}; {query} is appended as ?q= when omitted. */
  url: string;
  apiKey: string;
  /** Header that carries the key, e.g. Authorization or X-API-Key. */
  headerName: string;
  /** Header value template, e.g. "Bearer {key}". */
  headerValue: string;
  /** Dot path to the image array in the JSON response, e.g. "data.images". Empty = auto-detect. */
  responsePath: string;
}

export type ImageSearchConfigErrorKey = "urlRequired" | "urlInvalid";

export function normalizeImageSearchConfig(config: Partial<ImageSearchApiConfig>): ImageSearchApiConfig {
  return {
    url: (config.url ?? "").trim(),
    apiKey: (config.apiKey ?? "").trim(),
    headerName: (config.headerName ?? "").trim(),
    headerValue: (config.headerValue ?? "").trim(),
    responsePath: (config.responsePath ?? "").trim(),
  };
}

export function imageSearchConfigErrorKey(config: Partial<ImageSearchApiConfig>): ImageSearchConfigErrorKey | null {
  const url = config.url?.trim();
  if (!url) return "urlRequired";
  const probe = url.replace(/\{(query|key|limit)\}/g, "x");
  try {
    const parsed = new URL(probe);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "urlInvalid";
  } catch {
    return "urlInvalid";
  }
  return null;
}

/** Reads a config from untrusted JSON (localStorage or a request body). */
export function parseImageSearchConfig(raw: unknown): {
  config?: ImageSearchApiConfig;
  errorKey?: ImageSearchConfigErrorKey;
  error?: string;
} {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") return { error: "Image search settings must be an object." };
  const value = raw as Record<string, unknown>;
  const config = normalizeImageSearchConfig({
    url: typeof value.url === "string" ? value.url : "",
    apiKey: typeof value.apiKey === "string" ? value.apiKey : "",
    headerName: typeof value.headerName === "string" ? value.headerName : "",
    headerValue: typeof value.headerValue === "string" ? value.headerValue : "",
    responsePath: typeof value.responsePath === "string" ? value.responsePath : "",
  });
  const errorKey = imageSearchConfigErrorKey(config);
  if (errorKey) {
    return {
      errorKey,
      error: errorKey === "urlRequired" ? "Image search API URL is required." : "Image search API URL must start with http:// or https://.",
    };
  }
  return { config };
}

/** The config supplied through .env, if complete and valid. */
export function imageSearchConfigFromEnv(env: NodeJS.ProcessEnv = process.env): ImageSearchApiConfig | null {
  const url = env.IMAGE_SEARCH_API_URL?.trim();
  if (!url) return null;
  const config = normalizeImageSearchConfig({
    url,
    apiKey: env.IMAGE_SEARCH_API_KEY ?? "",
    headerName: env.IMAGE_SEARCH_API_HEADER ?? "",
    headerValue: env.IMAGE_SEARCH_API_HEADER_VALUE ?? "",
    responsePath: env.IMAGE_SEARCH_API_RESPONSE_PATH ?? "",
  });
  return imageSearchConfigErrorKey(config) ? null : config;
}

/** The key-free config returned to the browser, plus whether a key is stored. */
export type RedactedImageSearchConfig = ImageSearchApiConfig & { apiKey: ""; apiKeySet: boolean };

/** Strips the API key before the config leaves the server. */
export function redactImageSearchConfig(
  config: ImageSearchApiConfig | null | undefined,
): RedactedImageSearchConfig | null {
  if (!config) return null;
  return { ...config, apiKey: "", apiKeySet: Boolean(config.apiKey) };
}

/**
 * Merges a Settings update with the stored key: the form never sees the saved
 * key, so a blank `apiKey` keeps the one already persisted; a new key replaces it.
 */
export function mergeImageSearchConfigUpdate(
  raw: unknown,
  stored: ImageSearchApiConfig | null,
): { config?: ImageSearchApiConfig; errorKey?: ImageSearchConfigErrorKey; error?: string } {
  const parsed = parseImageSearchConfig(raw);
  if (parsed.error || !parsed.config) return parsed;
  const config = parsed.config;
  if (!config.apiKey && stored?.apiKey) config.apiKey = stored.apiKey;
  return { config };
}
