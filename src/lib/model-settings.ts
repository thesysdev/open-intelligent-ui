// The model endpoint chosen in Settings, kept in localStorage and attached to
// each chat request. Absent means: use the model the server is configured with.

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
