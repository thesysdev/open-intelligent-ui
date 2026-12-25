// Model ids look like "openai/gpt-6.1-sol", "qwen3.8:27b" or
// "meta-llama/llama-3.1-8b-instruct:free". Only the characters those ids use
// are accepted, on both the browser and the server.
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,199}$/;

export function isValidModelId(value: string): boolean {
  return MODEL_ID.test(value);
}
