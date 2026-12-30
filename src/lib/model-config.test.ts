import { describe, expect, it } from "vitest";
import {
  maskSecret,
  redactModelConfig,
  resolveModelConfigUpdate,
  type ModelConfig,
} from "./model-config";

const stored: ModelConfig = {
  protocol: "openai-chat",
  baseUrl: "https://api.example.com/v1",
  apiKey: "sk-secret-1234",
  model: "demo-model",
};

describe("maskSecret", () => {
  it("shows only the last four characters behind bullets", () => {
    expect(maskSecret("sk-secret-1234")).toBe("••••1234");
    expect(maskSecret("abcd")).toBe("••••abcd");
  });
  it("returns an empty string for missing or blank secrets", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("   ")).toBe("");
    expect(maskSecret(null)).toBe("");
    expect(maskSecret(undefined)).toBe("");
  });
});

describe("redactModelConfig", () => {
  it("never includes the raw key but reports that one is set", () => {
    const redacted = redactModelConfig(stored)!;
    expect(redacted.apiKey).toBe("");
    expect(redacted.apiKeySet).toBe(true);
    expect(redacted.apiKeyHint).toBe("••••1234");
    expect(redacted.baseUrl).toBe(stored.baseUrl);
    expect(redacted.model).toBe(stored.model);
    expect(JSON.stringify(redacted)).not.toContain("sk-secret");
  });
  it("handles a config without a key and null input", () => {
    expect(redactModelConfig({ ...stored, apiKey: "" })?.apiKeySet).toBe(false);
    expect(redactModelConfig(null)).toBeNull();
    expect(redactModelConfig(undefined)).toBeNull();
  });
});

describe("resolveModelConfigUpdate", () => {
  it("preserves the stored key when the update leaves apiKey blank", () => {
    const { config, error } = resolveModelConfigUpdate(
      { protocol: stored.protocol, baseUrl: stored.baseUrl, model: stored.model, apiKey: "" },
      stored,
    );
    expect(error).toBeUndefined();
    expect(config?.apiKey).toBe("sk-secret-1234");
  });

  it("replaces the key when a new one is typed", () => {
    const { config } = resolveModelConfigUpdate({ ...stored, apiKey: "sk-new-9999" }, stored);
    expect(config?.apiKey).toBe("sk-new-9999");
  });

  it("requires a key when nothing is stored", () => {
    const { error } = resolveModelConfigUpdate(
      { protocol: stored.protocol, baseUrl: stored.baseUrl, model: stored.model, apiKey: "  " },
      null,
    );
    expect(error).toMatch(/API key/i);
  });

  it("rejects malformed updates and accepts explicit null as a clear signal", () => {
    expect(resolveModelConfigUpdate("nope", stored).error).toMatch(/object/);
    expect(resolveModelConfigUpdate(null, stored)).toEqual({});
  });
});
