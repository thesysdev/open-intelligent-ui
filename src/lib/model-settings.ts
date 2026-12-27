// The model endpoint chosen in Settings, kept in localStorage and attached to
// each chat request, and also persisted on the server so it survives restarts
// and is available to every browser. Absent means: use the model the server
// is configured with in .env.

import { withBase } from "./base-path";
import { modelConfigError, parseModelConfig, type ModelConfig } from "./model-config";

const CONFIG_KEY = "oiu:model-config";

export function readModelConfig(): ModelConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const { config } = parseModelConfig(JSON.parse(raw) as unknown);
    return config ?? null;
  } catch {
    return null;
  }
}

export function writeModelConfig(config: ModelConfig | null) {
  try {
    if (config) {
      if (modelConfigError(config)) return;
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(CONFIG_KEY);
    }
  } catch {
    // Blocked storage: the choice applies to this page only.
  }
}

/** The config persisted by a previous Settings save on the server. */
export async function fetchServerModelConfig(): Promise<{ ok: boolean; config: ModelConfig | null }> {
  try {
    const response = await fetch(withBase("/api/model-config"), { cache: "no-store" });
    if (!response.ok) return { ok: false, config: null };
    const data = (await response.json()) as { config?: unknown };
    const { config } = parseModelConfig(data.config);
    return { ok: true, config: config ?? null };
  } catch {
    return { ok: false, config: null };
  }
}

/** Saves (or clears, with null) the config on the server. */
export async function saveServerModelConfig(config: ModelConfig | null): Promise<boolean> {
  try {
    const response = await fetch(withBase("/api/model-config"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// fetch for fetchLLM: adds the saved endpoint to each request body. It is read
// on every call, so a change in Settings applies to the next message.
export const modelFetch: typeof fetch = (input, init) => {
  const config = typeof window === "undefined" ? null : readModelConfig();
  if (config && typeof init?.body === "string") {
    try {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      body.modelConfig = config;
      return fetch(input, { ...init, body: JSON.stringify(body) });
    } catch {
      // Not JSON: send the request unchanged.
    }
  }
  return fetch(input, init);
};
