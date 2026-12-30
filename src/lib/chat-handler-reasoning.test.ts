import spec from "@/generated/spec.json";
import type { LibrarySpec } from "@openuidev/lang-core";
import { afterEach, describe, expect, it, vi } from "vitest";

function chatCompletionChunks() {
  const chunk = (delta: Record<string, unknown>, finish_reason: string | null = null) => ({
    id: "chatcmpl-test",
    object: "chat.completion.chunk",
    created: 1,
    model: "mock-model",
    choices: [{ index: 0, delta, finish_reason }],
  });
  const frames = [
    chunk({ role: "assistant", content: "", reasoning_content: "Let me " }),
    chunk({ reasoning_content: "think." }),
    chunk({ content: "Hello" }),
    chunk({}, "stop"),
  ];
  return frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("") + "data: [DONE]\n\n";
}

describe("chat handler reasoning relay", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("relays Chat Completions reasoning_content as reasoning events before the text", async () => {
    vi.resetModules();
    vi.stubEnv("LLM_BASE_URL", "https://mock.example/v1");
    vi.stubEnv("LLM_MODEL", "mock-model");
    vi.stubEnv("LLM_API_KEY", "test-key");
    vi.stubEnv("MODEL_PROVIDER", "");
    vi.stubEnv("OLLAMA_MODEL", "");

    let requestedUrl = "";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(chatCompletionChunks(), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

    const { createChatHandler } = await import("@/lib/chat-handler");
    const handler = createChatHandler(spec as unknown as LibrarySpec, { examples: [] });
    const response = await handler(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.text();
    const events = body
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)) as { type?: string; delta?: string });

    const reasoningText = events
      .filter((event) => event.type === "response.reasoning_text.delta")
      .map((event) => event.delta)
      .join("");
    expect(reasoningText).toBe("Let me think.");
    expect(events.some((event) => event.type === "response.reasoning_text.done")).toBe(true);
    expect(events.some((event) => event.type === "response.output_text.delta" && event.delta === "Hello")).toBe(true);

    const reasoningAt = events.findIndex((event) => event.type === "response.reasoning_text.delta");
    const textAt = events.findIndex((event) => event.type === "response.output_text.delta");
    expect(reasoningAt).toBeGreaterThan(-1);
    expect(reasoningAt).toBeLessThan(textAt);
    expect(requestedUrl).toContain("/chat/completions");
  });
});
