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

/** OpenAI-compatible base URL, with /v1 added when the user gave no path. */
export function openaiBaseUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl);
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
  const base = normalizeBaseUrl(baseUrl);
  let prefix = base;
  try {
    if (!/\/v1$/.test(new URL(base).pathname)) prefix = `${base}/v1`;
  } catch {
    prefix = `${base}/v1`;
  }
  return `${prefix}/${path}`;
}

/** What is wrong with the config, or null when it can be saved and sent. */
export function modelConfigError(config: Partial<ModelConfig>): string | null {
  if (!isModelProtocol(config.protocol)) return "Choose a protocol.";
  if (!config.baseUrl?.trim()) return "Base URL is required.";
  if (!isHttpUrl(config.baseUrl.trim())) return "Base URL must start with http:// or https://.";
  if (!config.apiKey?.trim()) return "API key is required.";
  if (!config.model?.trim()) return "Model is required.";
  if (!isValidModelId(config.model.trim())) return "Model id cannot contain spaces or special characters.";
  return null;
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
