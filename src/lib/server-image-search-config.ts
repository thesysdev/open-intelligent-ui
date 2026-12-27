// Server-side persistence for the custom image search API configured in
// Settings. A saved Settings config wins over the .env config; when neither is
// set, the built-in engine chain is used.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  imageSearchConfigErrorKey,
  imageSearchConfigFromEnv,
  parseImageSearchConfig,
  type ImageSearchApiConfig,
} from "./image-search-config";

function configFilePath(): string {
  const override = process.env.OPENUI_IMAGE_SEARCH_CONFIG_PATH?.trim();
  if (override) return override;
  return path.join(os.homedir(), ".openui-intelligent-ui", "image-search-config.json");
}

export async function readStoredImageSearchConfig(): Promise<ImageSearchApiConfig | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ configFilePath(), "utf8");
    const { config } = parseImageSearchConfig(JSON.parse(raw) as unknown);
    return config ?? null;
  } catch {
    return null;
  }
}

export async function writeStoredImageSearchConfig(config: ImageSearchApiConfig | null): Promise<void> {
  const file = configFilePath();
  if (config === null) {
    try {
      await fs.unlink(/*turbopackIgnore: true*/ file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    return;
  }
  const errorKey = imageSearchConfigErrorKey(config);
  if (errorKey) throw new Error(errorKey);

  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ temp, JSON.stringify(config, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(/*turbopackIgnore: true*/ temp, file);
}

/** Saved Settings config, else .env config, else null (built-in engines). */
export async function resolveImageSearchConfig(): Promise<ImageSearchApiConfig | null> {
  return (await readStoredImageSearchConfig()) ?? imageSearchConfigFromEnv();
}
