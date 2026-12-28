import { withBase } from "./base-path";
import { parseImageSearchConfig, type ImageSearchApiConfig } from "./image-search-config";

/** The image search API saved in Settings, plus whether .env provides one. */
export async function fetchImageSearchConfig(): Promise<{
  ok: boolean;
  config: ImageSearchApiConfig | null;
  envConfigured: boolean;
  keySet: boolean;
}> {
  try {
    const response = await fetch(withBase("/api/image-search-config"), { cache: "no-store" });
    if (!response.ok) return { ok: false, config: null, envConfigured: false, keySet: false };
    const data = (await response.json()) as {
      config?: (ImageSearchApiConfig & { apiKeySet?: boolean }) | null;
      envConfigured?: unknown;
    };
    const keySet = data.config?.apiKeySet === true;
    const { config } = parseImageSearchConfig(data.config);
    return { ok: true, config: config ?? null, envConfigured: data.envConfigured === true, keySet };
  } catch {
    return { ok: false, config: null, envConfigured: false, keySet: false };
  }
}

/** Saves (or clears, with null) the custom image search API on the server. */
export async function saveImageSearchConfig(config: ImageSearchApiConfig | null): Promise<boolean> {
  try {
    const response = await fetch(withBase("/api/image-search-config"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
