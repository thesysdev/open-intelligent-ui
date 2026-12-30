// Model connection settings: protocol, base URL, API key and model id. Entered
// in Settings, kept in the browser, and sent with each chat request so the
// server can call the chosen endpoint instead of the one in .env. Shared by
// the Settings page, the models proxy and the chat handler.

import { isValidModelId } from "./model-id";

export type ModelProtocol = "openai-chat" | "openai-responses" | "anthropic";

export interface ModelConfig {
  protocol: ModelProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ProtocolOption {
  id: ModelProtocol;
  label: string;
  description: string;
  baseUrlPlaceholder: string;
}

export const MODEL_PROTOCOLS: ProtocolOption[] = [
  {
    id: "openai-chat",
    label: "OpenAI Chat Completions",
    description: "OpenAI, OpenRouter, DeepSeek, Ollama and other OpenAI-compatible endpoints.",
    baseUrlPlaceholder: "https://api.openai.com/v1",
  },
  {
    id: "openai-responses",
    label: "OpenAI Responses",
    description: "Endpoints that implement the OpenAI Responses API.",
    baseUrlPlaceholder: "https://api.openai.com/v1",
  },
  {
    id: "anthropic",
    label: "Anthropic Messages",
    description: "Claude and Anthropic-compatible endpoints.",
    baseUrlPlaceholder: "https://api.anthropic.com/v1",
  },
];

export function isModelProtocol(value: unknown): value is ModelProtocol {
  return value === "openai-chat" || value === "openai-responses" || value === "anthropic";
}

export function protocolOption(protocol: ModelProtocol): ProtocolOption {
  return MODEL_PROTOCOLS.find((option) => option.id === protocol) ?? MODEL_PROTOCOLS[0];
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

// Users often paste the full endpoint they call (…/chat/completions,
// …/responses, …/messages, …/models) instead of the API root. Strip that
// suffix before adding the path for a request.
const ENDPOINT_SUFFIXES = ["/chat/completions", "/responses", "/messages", "/completions", "/models"];

function stripEndpointPath(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl);
  try {
    const url = new URL(base);
    let pathname = url.pathname.replace(/\/+$/, "");
    const lower = pathname.toLowerCase();
    for (const suffix of ENDPOINT_SUFFIXES) {
      if (lower.endsWith(suffix)) {
        pathname = pathname.slice(0, -suffix.length);
        break;
      }
    }
    url.pathname = pathname || "/";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return base;
  }
}

/** OpenAI-compatible base URL, with /v1 added when the user gave no path. */
export function openaiBaseUrl(baseUrl: string): string {
  const base = stripEndpointPath(baseUrl);
  try {
    const { pathname } = new URL(base);
    if (pathname === "/" || pathname === "") return `${base}/v1`;
  } catch {
    // Not a full URL: validation rejects it before it is used.
  }
  return base;
}

/** Anthropic's base URL with /v1 added unless it already ends in /v1. */
export function anthropicUrl(baseUrl: string, path: string): string {
  const base = stripEndpointPath(baseUrl);
  let prefix = base;
  try {
    if (!/\/v1$/.test(new URL(base).pathname)) prefix = `${base}/v1`;
  } catch {
    prefix = `${base}/v1`;
  }
  return `${prefix}/${path}`;
}

export type ModelConfigErrorKey =
  | "protocol"
  | "baseUrlRequired"
  | "baseUrlInvalid"
  | "apiKeyRequired"
  | "modelRequired"
  | "modelInvalid";

/** The first problem with the config as a stable key, for localized messages. */
export function modelConfigErrorKey(config: Partial<ModelConfig>): ModelConfigErrorKey | null {
  if (!isModelProtocol(config.protocol)) return "protocol";
  if (!config.baseUrl?.trim()) return "baseUrlRequired";
  if (!isHttpUrl(config.baseUrl.trim())) return "baseUrlInvalid";
  if (!config.apiKey?.trim()) return "apiKeyRequired";
  if (!config.model?.trim()) return "modelRequired";
  if (!isValidModelId(config.model.trim())) return "modelInvalid";
  return null;
}

const MODEL_CONFIG_ERROR_MESSAGES: Record<ModelConfigErrorKey, string> = {
  protocol: "Choose a protocol.",
  baseUrlRequired: "Base URL is required.",
  baseUrlInvalid: "Base URL must start with http:// or https://.",
  apiKeyRequired: "API key is required.",
  modelRequired: "Model is required.",
  modelInvalid: "Model id cannot contain spaces or special characters.",
};

/** What is wrong with the config, or null when it can be saved and sent. */
export function modelConfigError(config: Partial<ModelConfig>): string | null {
  const key = modelConfigErrorKey(config);
  return key ? MODEL_CONFIG_ERROR_MESSAGES[key] : null;
}

/** Reads a ModelConfig from untrusted JSON (localStorage or a request body). */
export function parseModelConfig(raw: unknown): { config?: ModelConfig; error?: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") return { error: "Model settings must be an object." };
  const value = raw as Record<string, unknown>;
  const config: Partial<ModelConfig> = {
    protocol: value.protocol as ModelProtocol,
    baseUrl: typeof value.baseUrl === "string" ? normalizeBaseUrl(value.baseUrl) : "",
    apiKey: typeof value.apiKey === "string" ? value.apiKey.trim() : "",
    model: typeof value.model === "string" ? value.model.trim() : "",
  };
  const error = modelConfigError(config);
  return error ? { error } : { config: config as ModelConfig };
}

/** Short non-reversible hint for a saved secret, e.g. `••••1234`. */
export function maskSecret(secret: string | null | undefined): string {
  const tail = (secret ?? "").trim().slice(-4);
  return tail ? `••••${tail}` : "";
}

/** A ModelConfig safe to send to the browser: the key itself is never included. */
export interface RedactedModelConfig extends Omit<ModelConfig, "apiKey"> {
  apiKey: "";
  apiKeySet: boolean;
  apiKeyHint: string;
}

/** Strips the API key from a config before it leaves the server. */
export function redactModelConfig(config: ModelConfig | null | undefined): RedactedModelConfig | null {
  if (!config) return null;
  return {
    protocol: config.protocol,
    baseUrl: config.baseUrl,
    model: config.model,
    apiKey: "",
    apiKeySet: Boolean(config.apiKey),
    apiKeyHint: maskSecret(config.apiKey),
  };
}

/**
 * Applies a Settings update to the server-stored config. The settings form never
 * receives the saved key, so a blank `apiKey` in the update means "keep the key
 * already on the server"; a non-empty key replaces it. The merged result is
 * validated exactly like a freshly submitted config.
 */
export function resolveModelConfigUpdate(
  raw: unknown,
  stored: ModelConfig | null,
): { config?: ModelConfig; error?: string } {
  if (raw === null) return {};
  if (typeof raw !== "object") return { error: "Model settings must be an object." };
  const value = raw as Record<string, unknown>;
  const incomingKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  const config: ModelConfig = {
    protocol: value.protocol as ModelProtocol,
    baseUrl: typeof value.baseUrl === "string" ? normalizeBaseUrl(value.baseUrl) : "",
    model: typeof value.model === "string" ? value.model.trim() : "",
    apiKey: incomingKey || stored?.apiKey || "",
  };
  const error = modelConfigError(config);
  return error ? { error } : { config };
}
