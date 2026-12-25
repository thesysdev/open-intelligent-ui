import { describe, expect, it } from "vitest";
import { createReasoningStreamAdapter, tagResponseThread } from "@/lib/reasoning-adapter";
import { reasoning } from "@/lib/reasoning-store";

function sseResponse(events: unknown[]) {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

describe("reasoning stream adapter", () => {
  it("captures reasoning deltas without disturbing the answer events", async () => {
    const response = sseResponse([
      {
        type: "response.output_item.added",
        item: { id: "m1", type: "message", role: "assistant", content: [], status: "in_progress" },
        output_index: 0,
      },
      { type: "response.reasoning_text.delta", item_id: "m1_reasoning", delta: "First " },
      { type: "response.reasoning_text.delta", item_id: "m1_reasoning", delta: "think." },
      { type: "response.output_text.delta", item_id: "m1", delta: "Hello" },
      { type: "response.output_text.done", item_id: "m1", text: "Hello" },
      { type: "response.completed" },
    ]);
    tagResponseThread(response, "thread-reasoning-1");
    reasoning.begin("thread-reasoning-1");

    const adapter = createReasoningStreamAdapter();
    const events: Array<{ type?: string; delta?: string }> = [];
    for await (const event of adapter.parse(response)) events.push(event as { type?: string; delta?: string });

    expect(events.some((event) => event.type === "TEXT_MESSAGE_CONTENT" && event.delta === "Hello")).toBe(true);
    const snapshot = reasoning.get("thread-reasoning-1");
    expect(snapshot?.text).toBe("First think.");
    expect(snapshot?.phase).toBe("done");
    expect(snapshot?.endedAt).not.toBeNull();
  });

  it("also reads summarized reasoning events from the Responses API", async () => {
    const response = sseResponse([
      { type: "response.reasoning_summary_text.delta", item_id: "r1", summary_index: 0, delta: "step one" },
      { type: "response.output_text.delta", item_id: "m2", delta: "answer" },
      { type: "response.completed" },
    ]);
    tagResponseThread(response, "thread-reasoning-2");
    reasoning.begin("thread-reasoning-2");

    const adapter = createReasoningStreamAdapter();
    for await (const _event of adapter.parse(response)) {
      // drain
    }

    const snapshot = reasoning.get("thread-reasoning-2");
    expect(snapshot?.text).toBe("step one");
    expect(snapshot?.phase).toBe("done");
  });

  it("leaves untagged responses to the stock adapter", async () => {
    const response = sseResponse([
      { type: "response.output_text.delta", item_id: "m3", delta: "plain" },
      { type: "response.completed" },
    ]);
    const adapter = createReasoningStreamAdapter();
    const events: Array<{ type?: string; delta?: string }> = [];
    for await (const event of adapter.parse(response)) events.push(event as { type?: string; delta?: string });
    expect(events.some((event) => event.type === "TEXT_MESSAGE_CONTENT" && event.delta === "plain")).toBe(true);
  });
});
