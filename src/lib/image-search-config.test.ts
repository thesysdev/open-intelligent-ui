import { describe, expect, it } from "vitest";
import {
  mergeImageSearchConfigUpdate,
  redactImageSearchConfig,
  type ImageSearchApiConfig,
} from "./image-search-config";

const stored: ImageSearchApiConfig = {
  url: "https://img.example.com/search?q={query}&key={key}",
  apiKey: "img-secret-key",
  headerName: "Authorization",
  headerValue: "Bearer {key}",
  responsePath: "data.images",
};

describe("redactImageSearchConfig", () => {
  it("strips the key and flags whether one was set", () => {
    const redacted = redactImageSearchConfig(stored)!;
    expect(redacted.apiKey).toBe("");
    expect(redacted.apiKeySet).toBe(true);
    expect(redacted.url).toBe(stored.url);
    expect(JSON.stringify(redacted)).not.toContain("img-secret-key");
    expect(redactImageSearchConfig({ ...stored, apiKey: "" })?.apiKeySet).toBe(false);
    expect(redactImageSearchConfig(null)).toBeNull();
  });
});

describe("mergeImageSearchConfigUpdate", () => {
  it("keeps the stored key when the submitted key is blank", () => {
    const { config, error } = mergeImageSearchConfigUpdate({ ...stored, apiKey: "" }, stored);
    expect(error).toBeUndefined();
    expect(config?.apiKey).toBe("img-secret-key");
  });

  it("uses a newly submitted key", () => {
    const { config } = mergeImageSearchConfigUpdate({ ...stored, apiKey: "new-key" }, stored);
    expect(config?.apiKey).toBe("new-key");
  });

  it("rejects a missing or invalid URL", () => {
    expect(mergeImageSearchConfigUpdate({ ...stored, url: "" }, stored).errorKey).toBe("urlRequired");
    expect(mergeImageSearchConfigUpdate({ ...stored, url: "ftp://x" }, stored).errorKey).toBe("urlInvalid");
  });
});
