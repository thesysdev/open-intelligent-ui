// The model endpoint saved in Settings, persisted as JSON on the machine
// running the app so it survives server restarts and is shared by every
// browser. OPENUI_MODEL_CONFIG_PATH overrides the default location.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { modelConfigError, parseModelConfig, type ModelConfig } from "./model-config";

function configFilePath(): string {
  const override = process.env.OPENUI_MODEL_CONFIG_PATH?.trim();
  if (override) return override;
  return path.join(os.homedir(), ".openui-intelligent-ui", "model-config.json");
}

export async function readStoredModelConfig(): Promise<ModelConfig | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ configFilePath(), "utf8");
    const { config } = parseModelConfig(JSON.parse(raw) as unknown);
    return config ?? null;
  } catch {
    return null;
  }
}

export async function writeStoredModelConfig(config: ModelConfig | null): Promise<void> {
  const file = configFilePath();
  if (config === null) {
    try {
      await fs.unlink(/*turbopackIgnore: true*/ file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    return;
  }
  const error = modelConfigError(config);
  if (error) throw new Error(error);

  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ temp, JSON.stringify(config, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(/*turbopackIgnore: true*/ temp, file);
}
