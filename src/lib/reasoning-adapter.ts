import type { StreamProtocolAdapter } from "@openuidev/react-headless";
import { openAIResponsesAdapter } from "@openuidev/react-ui";
import { reasoning } from "@/lib/reasoning-store";

// Wraps the OpenAI Responses stream adapter so reasoning tokens are captured
// for the Working indicator / thinking block. The upstream bytes are passed
// through untouched: the stock adapter keeps parsing the text, tool calls and
// everything else exactly as before; this tap only watches `data:` lines.

const threads = new WeakMap<Response, string>();

/** Associates a response with the thread whose run produced it. */
export function tagResponseThread(response: Response, threadId: string) {
  threads.set(response, threadId);
}

const REASONING_DELTA_EVENTS = new Set([
  // Our backend (Chat Completions / Anthropic relays) and the Responses API's
  // raw reasoning stream use this one.
  "response.reasoning_text.delta",
  // OpenAI Responses' summarized reasoning stream.
  "response.reasoning_summary_text.delta",
]);

const FINISH_EVENTS = new Set([
  "response.completed",
  "response.incomplete",
  "response.failed",
  "error",
]);

function inspectEvent(event: unknown, threadId: string) {
  if (!event || typeof event !== "object") return;
  const { type, delta } = event as { type?: unknown; delta?: unknown };
  if (typeof type !== "string") return;
  if (REASONING_DELTA_EVENTS.has(type)) {
    if (typeof delta === "string" && delta) reasoning.append(threadId, delta);
  } else if (type === "response.output_text.delta") {
    // The visible answer has started; reasoning is complete for this phase.
    reasoning.markAnswering(threadId);
  } else if (FINISH_EVENTS.has(type)) {
    reasoning.finish(threadId);
  }
}

export function createReasoningStreamAdapter(): StreamProtocolAdapter {
  const base = openAIResponsesAdapter();
  return {
    parse(response: Response) {
      const threadId = threads.get(response);
      const body = response.body;
      if (!threadId || !body) return base.parse(response);

      const decoder = new TextDecoder();
      let buffer = "";
      const readLine = (line: string) => {
        const text = line.replace(/\r$/, "");
        if (!text.startsWith("data:")) return;
        const data = text.slice(5).trim();
        if (!data || data === "[DONE]") return;
        try {
          inspectEvent(JSON.parse(data), threadId);
        } catch {
          // Not JSON (keep-alive comment or partial frame): the base adapter will decide.
        }
      };

      const tapped = body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            controller.enqueue(chunk);
            buffer += decoder.decode(chunk, { stream: true });
            let newline = buffer.indexOf("\n");
            while (newline !== -1) {
              readLine(buffer.slice(0, newline));
              buffer = buffer.slice(newline + 1);
              newline = buffer.indexOf("\n");
            }
          },
          flush() {
            buffer += decoder.decode();
            if (buffer) readLine(buffer);
          },
        }),
      );

      const wrapped = new Response(tapped, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });

      const events = base.parse(wrapped);
      return (async function* () {
        try {
          yield* events;
        } finally {
          // Covers normal completion, errors and aborts (cancelled runs).
          reasoning.finish(threadId);
        }
      })();
    },
  };
}
