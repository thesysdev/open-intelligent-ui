import { hasAllowedOrigin } from "@/lib/same-origin";
import { anthropicUrl, openaiBaseUrl, parseModelConfig, protocolOption, type ModelConfig } from "@/lib/model-config";
import { readStoredModelConfig } from "@/lib/server-model-config";
import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import type { PromptOptions } from "@openuidev/react-lang";
import OpenAI from "openai";
import type { ReasoningEffort } from "openai/resources/shared";
import type { ChatCompletionChunk, ChatCompletionCreateParamsStreaming, ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { ResponseInputItem } from "openai/resources/responses/responses";

// Two ways to reach a model, chosen by environment variables:
//
// OpenUI Cloud (default, THESYS_API_KEY): the Responses API on OpenUI Gateway.
// cloud: true sends this library's spec, so Gateway builds the prompt and
// validates and corrects the OpenUI Lang it streams back.
//
// Direct (LLM_BASE_URL, or the Ollama shortcuts): any OpenAI-compatible Chat
// Completions endpoint, such as OpenRouter, Ollama or LM Studio. The full
// OpenUI 1.0 prompt is built here from the same spec and prompt options, and
// the model's text is relayed as Responses events, so the browser stream is
// the same for both. The output is not corrected.
//
// Neither gets an image search tool: SearchImage finds its own photo for its query.

// Low effort answers about five times sooner with the same quality of UI;
// LLM_REASONING_EFFORT=default sends no effort at all (the model's own default).
const effortSetting = process.env.LLM_REASONING_EFFORT ?? "low";
const effort = effortSetting === "default" || effortSetting === "" ? undefined : (effortSetting as ReasoningEffort);

const useOllama = process.env.MODEL_PROVIDER === "ollama" || !!process.env.OLLAMA_MODEL;
const direct = process.env.LLM_BASE_URL
  ? { name: "LLM", baseURL: process.env.LLM_BASE_URL, apiKey: process.env.LLM_API_KEY, model: process.env.LLM_MODEL }
  : useOllama
    ? { name: "Ollama", baseURL: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1", apiKey: "ollama", model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b" }
    : null;

const DEFAULT_CLOUD_MODEL = process.env.THESYS_MODEL ?? "openai/gpt-6.1-sol";

/** The configured provider and default model, shown in the app's Settings page. */
export function chatBackendConfig() {
  if (!direct) {
    // Without a Gateway key there is no server default model configured.
    return {
      provider: "OpenUI Gateway",
      model: process.env.THESYS_API_KEY ? DEFAULT_CLOUD_MODEL : "",
    };
  }
  let provider = direct.name;
  try {
    provider = new URL(direct.baseURL).host;
  } catch {
    // Not a full URL: keep the generic name.
  }
  return { provider, model: direct.model ?? "" };
}

const MAX_ITEMS = 60;
// Up to MAX_IMAGES compressed images (MAX_IMAGE_DATAURL_CHARS each in
// src/lib/attachments.ts) plus text blocks, with room for the JSON envelope.
const MAX_BODY_BYTES = 12_000_000;
const MAX_OUTPUT_TOKENS = 16_000;

type InputPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail: "auto" };

/** Normalizes an incoming message content (AG-UI or OpenAI-shaped parts) to Responses input parts. */
function inputPartsOf(content: unknown): InputPart[] | string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts: InputPart[] = [];
  for (const raw of content) {
    if (!raw || typeof raw !== "object") continue;
    const part = raw as Record<string, unknown>;
    if ((part.type === "text" || part.type === "input_text") && typeof part.text === "string") {
      parts.push({ type: "input_text", text: part.text });
    } else if (part.type === "input_image" && typeof part.image_url === "string") {
      parts.push({ type: "input_image", image_url: part.image_url, detail: "auto" });
    } else if (part.type === "binary" && typeof part.mimeType === "string" && part.mimeType.startsWith("image/")) {
      // AG-UI binary part, if a client sends messages before openAIConversationMessageFormat.toApi.
      const url =
        typeof part.url === "string"
          ? part.url
          : typeof part.data === "string"
            ? `data:${part.mimeType};base64,${part.data}`
            : null;
      if (url) parts.push({ type: "input_image", image_url: url, detail: "auto" });
    }
  }
  return parts;
}

// The browser sends the whole conversation each turn. Keep only user and
// assistant content: earlier tool calls already ran on the backend, and
// trusted instructions never come from the browser. Files attached in the
// composer are read in the browser (or via /api/extract-file for PDFs and
// Office documents) and arrive as text inside the user message; images arrive
// as image parts and are forwarded as vision inputs.
function toInput(messages: unknown): ResponseInputItem[] | null {
  if (!Array.isArray(messages)) return null;
  const items = messages.flatMap((item): ResponseInputItem[] => {
    if (!item || typeof item !== "object") return [];
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return [];
    if (role === "assistant") {
      const text =
        typeof content === "string"
          ? content
          : Array.isArray(content)
            ? content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("")
            : "";
      return [{ role, content: text } as ResponseInputItem];
    }
    const parsed = inputPartsOf(content);
    if (parsed === null) return [];
    if (typeof parsed === "string") return [{ role: "user", content: parsed } as ResponseInputItem];
    const hasImage = parsed.some((part) => part.type === "input_image");
    if (!hasImage) {
      const text = parsed.map((part) => (part.type === "input_text" ? part.text : "")).join("");
      return [{ role: "user", content: text } as ResponseInputItem];
    }
    return [{ role: "user", content: parsed } as ResponseInputItem];
  });
  return items.length ? items.slice(-MAX_ITEMS) : null;
}

/**
 * The chat's thread ID, sent as the Gateway session ID so the thread's turns show
 * as one session in the console. Thread IDs are UUIDs; anything that is not 1 to 256
 * visible ASCII characters is dropped, because a header can't carry it (the SDK throws
 * on non-ASCII and trims spaces).
 */
function sessionIdOf(threadId: unknown): string | null {
  return typeof threadId === "string" && /^[\x21-\x7e]{1,256}$/.test(threadId) ? threadId : null;
}

type ChatContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

/**
 * The conversation as Chat Completions messages. Text-only turns stay plain
 * strings (every OpenAI-compatible server accepts them); turns with images
 * become `text` / `image_url` part arrays.
 */
function toChatMessages(input: ResponseInputItem[]): ChatCompletionMessageParam[] {
  return input.map((item) => {
    const { role, content } = item as { role: "user" | "assistant"; content: unknown };
    if (typeof content === "string") return { role, content } as ChatCompletionMessageParam;
    const parts = Array.isArray(content) ? (content as InputPart[]) : [];
    if (!parts.some((part) => part.type === "input_image")) {
      const text = parts.map((part) => (part.type === "input_text" ? part.text : "")).join("");
      return { role, content: text } as ChatCompletionMessageParam;
    }
    const chatParts: ChatContentPart[] = parts.map((part) =>
      part.type === "input_image"
        ? { type: "image_url", image_url: { url: part.image_url } }
        : { type: "text", text: part.text },
    );
    return { role, content: chatParts } as unknown as ChatCompletionMessageParam;
  });
}

/** A Chat Completions stream as the Responses events the browser adapter reads. */
async function* asResponsesEvents(stream: AsyncIterable<ChatCompletionChunk>) {
  const id = `msg_${Date.now()}`;
  const reasoningId = `${id}_reasoning`;
  yield { type: "response.output_item.added", item: { id, type: "message", role: "assistant", content: [], status: "in_progress" }, output_index: 0 };
  let text = "";
  let reasoning = "";
  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta as
      | (ChatCompletionChunk.Choice.Delta & { reasoning_content?: string | null; reasoning?: string | null })
      | undefined;
    if (!delta) continue;
    // Reasoning models stream their chain of thought before the answer:
    // DeepSeek/Qwen call it `reasoning_content`, OpenRouter and others `reasoning`.
    const thought = delta.reasoning_content ?? delta.reasoning;
    if (thought) {
      reasoning += thought;
      yield { type: "response.reasoning_text.delta", item_id: reasoningId, output_index: 0, content_index: 0, delta: thought };
    }
    if (!delta.content) continue;
    text += delta.content;
    yield { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: delta.content };
  }
  if (reasoning) {
    yield { type: "response.reasoning_text.done", item_id: reasoningId, output_index: 0, content_index: 0, text: reasoning };
  }
  yield { type: "response.output_text.done", item_id: id, output_index: 0, content_index: 0, text };
  yield { type: "response.completed" };
}

type UpstreamError = Error & { status?: number };

function upstreamError(message: string, status?: number): UpstreamError {
  const error = new Error(message) as UpstreamError;
  error.status = status;
  return error;
}

/** The message in an upstream error body, or the body text cut short. */
function errorDetail(text: string): string {
  try {
    const data = JSON.parse(text) as { error?: { message?: unknown } | string; message?: unknown };
    const message = typeof data.error === "string" ? data.error : data.error?.message ?? data.message;
    if (typeof message === "string" && message) return message;
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return text.trim().slice(0, 300) || "upstream error";
}

/** The `data:` payloads of a server-sent event stream. */
async function* sseData(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        if (line.startsWith("data:")) yield line.slice(5).trim();
      }
    }
    const rest = buffer.replace(/\r$/, "");
    if (rest.startsWith("data:")) yield rest.slice(5).trim();
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

interface AnthropicStreamEvent {
  type?: string;
  delta?: { type?: string; text?: string; thinking?: string };
  error?: { message?: string };
}

/** An Anthropic Messages stream as the Responses events the browser adapter reads. */
async function* asAnthropicResponsesEvents(stream: ReadableStream<Uint8Array>) {
  const id = `msg_${Date.now()}`;
  const reasoningId = `${id}_reasoning`;
  yield { type: "response.output_item.added", item: { id, type: "message", role: "assistant", content: [], status: "in_progress" }, output_index: 0 };
  let text = "";
  let reasoning = "";
  for await (const data of sseData(stream)) {
    if (!data || data === "[DONE]") continue;
    let event: AnthropicStreamEvent;
    try {
      event = JSON.parse(data) as AnthropicStreamEvent;
    } catch {
      continue;
    }
    if (event.type === "content_block_delta" && event.delta?.type === "thinking_delta" && event.delta.thinking) {
      reasoning += event.delta.thinking;
      yield { type: "response.reasoning_text.delta", item_id: reasoningId, output_index: 0, content_index: 0, delta: event.delta.thinking };
    } else if (event.type === "content_block_delta" && event.delta?.type === "text_delta" && event.delta.text) {
      text += event.delta.text;
      yield { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: event.delta.text };
    } else if (event.type === "error") {
      throw new Error(event.error?.message ?? "Anthropic stream error");
    }
  }
  if (reasoning) {
    yield { type: "response.reasoning_text.done", item_id: reasoningId, output_index: 0, content_index: 0, text: reasoning };
  }
  yield { type: "response.output_text.done", item_id: id, output_index: 0, content_index: 0, text };
  yield { type: "response.completed" };
}

type AnthropicContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } | { type: "url"; url: string } };

function anthropicContent(content: unknown): string | AnthropicContentBlock[] {
  if (typeof content === "string") return content;
  const parts = Array.isArray(content) ? (content as InputPart[]) : [];
  const blocks: AnthropicContentBlock[] = parts.map((part) => {
    if (part.type === "input_text") return { type: "text", text: part.text };
    const dataUrl = /^data:([^;,]+);base64,([\s\S]*)$/.exec(part.image_url);
    return dataUrl
      ? { type: "image", source: { type: "base64", media_type: dataUrl[1]!, data: dataUrl[2]! } }
      : { type: "image", source: { type: "url", url: part.image_url } };
  });
  return blocks;
}

/** Anthropic wants user and assistant turns to alternate, so adjacent same-role turns are merged. */
function toAnthropicMessages(input: ResponseInputItem[]): Array<{ role: "user" | "assistant"; content: string | AnthropicContentBlock[] }> {
  const messages: Array<{ role: "user" | "assistant"; content: string | AnthropicContentBlock[] }> = [];
  for (const item of input) {
    const { role, content } = item as { role: "user" | "assistant"; content: unknown };
    const next = anthropicContent(content);
    const last = messages[messages.length - 1];
    if (!last || last.role !== role) {
      messages.push({ role, content: next });
    } else if (typeof last.content === "string" && typeof next === "string") {
      last.content += `\n\n${next}`;
    } else {
      const previous = typeof last.content === "string"
        ? last.content ? [{ type: "text" as const, text: last.content }] : []
        : last.content;
      const addition = typeof next === "string"
        ? next ? [{ type: "text" as const, text: next }] : []
        : next;
      last.content = [...previous, ...addition];
    }
  }
  return messages;
}

async function openAnthropicStream(
  config: ModelConfig,
  instructions: string,
  input: ResponseInputItem[],
  signal: AbortSignal,
): Promise<AsyncIterable<unknown>> {
  const response = await fetch(anthropicUrl(config.baseUrl, "messages"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: instructions,
      messages: toAnthropicMessages(input),
      stream: true,
    }),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw upstreamError(errorDetail(detail), response.status);
  }
  if (!response.body) throw upstreamError("The endpoint returned an empty response.");
  return asAnthropicResponsesEvents(response.body);
}

/** A stream from the endpoint saved in Settings, relayed in the same event shape as the default backend. */
async function openCustomStream(
  config: ModelConfig,
  instructions: string,
  input: ResponseInputItem[],
  signal: AbortSignal,
): Promise<AsyncIterable<unknown>> {
  if (config.protocol === "anthropic") {
    return openAnthropicStream(config, instructions, input, signal);
  }
  const client = new OpenAI({ apiKey: config.apiKey, baseURL: openaiBaseUrl(config.baseUrl) });
  if (config.protocol === "openai-responses") {
    return client.responses.create(
      {
        model: config.model,
        instructions,
        input,
        stream: true,
        max_output_tokens: MAX_OUTPUT_TOKENS,
        ...(effort ? { reasoning: { effort } } : {}),
      },
      { signal },
    );
  }
  return asResponsesEvents(
    await client.chat.completions.create(
      {
        model: config.model,
        messages: [{ role: "system", content: instructions }, ...toChatMessages(input)],
        stream: true,
        // OpenRouter reads reasoning.effort; OpenAI-style servers read reasoning_effort.
        ...(effort ? { reasoning_effort: effort, reasoning: { effort } } : {}),
      } as ChatCompletionCreateParamsStreaming,
      { signal },
    ),
  );
}

/** A POST handler that answers with the given library spec and prompt options. */
export function createChatHandler(librarySpec: LibrarySpec, promptOptions: PromptOptions) {
  // The full prompt for any endpoint that is not OpenUI Gateway (custom Settings endpoints included).
  const localInstructions = generateSystemPrompt({ library: librarySpec, promptOptions });
  const backend = direct
    ? {
        kind: "direct" as const,
        name: direct.name,
        model: direct.model ?? "",
        instructions: localInstructions,
        connect: () => new OpenAI({ apiKey: direct.apiKey ?? "none", baseURL: direct.baseURL }),
        missingConfig: direct.model ? undefined : "LLM_MODEL is not set. Set it to the model id your LLM_BASE_URL serves.",
      }
    : {
        kind: "cloud" as const,
        name: "OpenUI Gateway",
        model: DEFAULT_CLOUD_MODEL,
        instructions: generateSystemPrompt({
          cloud: true,
          library: librarySpec,
          promptOptions: { examples: promptOptions.examples, additionalRules: promptOptions.additionalRules },
        }),
        connect: () => new OpenAI({ apiKey: process.env.THESYS_API_KEY, baseURL: process.env.THESYS_BASE_URL ?? "https://api.thesys.dev/v1/embed" }),
        missingConfig: process.env.THESYS_API_KEY
          ? undefined
          : "THESYS_API_KEY is not set. Add it to .env, or set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL to use any OpenAI-compatible API.",
      };

  // Created on first request so the app builds without any keys set.
  let client: OpenAI | undefined;

  return async function POST(req: Request) {
    // No sign-in, so only the app's own pages may spend the Gateway key (see same-origin.ts).
    if (!hasAllowedOrigin(req)) return Response.json({ error: { message: "Not allowed." } }, { status: 403 });
    if (!req.headers.get("content-type")?.includes("application/json")) {
      return Response.json({ error: { message: "expected application/json" } }, { status: 415 });
    }
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return Response.json({ error: { message: "request body too large" } }, { status: 413 });
    }
    let input: ResponseInputItem[] | null;
    let sessionId: string | null = null;
    let modelConfig: ModelConfig | null = null;
    try {
      const body = JSON.parse(raw) as { messages?: unknown; threadId?: unknown; modelConfig?: unknown };
      input = toInput(body.messages);
      sessionId = sessionIdOf(body.threadId);
      // The endpoint saved in Settings; absent means the one configured in .env.
      const parsedConfig = parseModelConfig(body.modelConfig);
      if (parsedConfig.error) {
        return Response.json({ error: { message: parsedConfig.error } }, { status: 400 });
      }
      modelConfig = parsedConfig.config ?? null;
    } catch {
      input = null;
    }
    if (!input) return Response.json({ error: { message: "messages must be a non-empty array" } }, { status: 400 });

    // A browser without a saved local config (or one that hasn't loaded it
    // yet) uses the endpoint persisted by Settings on the server.
    if (!modelConfig) modelConfig = await readStoredModelConfig();

    const hasImages = input.some((item) => {
      const content = (item as { content?: unknown }).content;
      return Array.isArray(content) && content.some((part) => (part as { type?: string })?.type === "input_image");
    });

    if (!modelConfig && backend.missingConfig) {
      return Response.json({ error: { message: backend.missingConfig } }, { status: 500 });
    }

    const backendName = modelConfig ? protocolOption(modelConfig.protocol).label : backend.name;

    let events: AsyncIterable<unknown>;
    try {
      if (modelConfig) {
        events = await openCustomStream(modelConfig, localInstructions, input, req.signal);
      } else {
        client ??= backend.connect();
        events =
          backend.kind === "cloud"
            ? await client.responses.create(
                {
                  model: backend.model,
                  instructions: backend.instructions,
                  input,
                  store: false,
                  // The longest answers (a game in HtmlView) are about 2,500 tokens; this only stops runaways.
                  max_output_tokens: MAX_OUTPUT_TOKENS,
                  ...(effort ? { reasoning: { effort } } : {}),
                  stream: true,
                },
                {
                  signal: req.signal, // propagate browser aborts
                  // store is false, so without this header each turn would be its own session.
                  ...(sessionId ? { headers: { "x-thesys-session-id": sessionId } } : {}),
                },
              )
            : asResponsesEvents(
                await client.chat.completions.create(
                  {
                    model: backend.model,
                    messages: [{ role: "system", content: backend.instructions }, ...toChatMessages(input)],
                    stream: true,
                    // OpenRouter reads reasoning.effort; OpenAI-style servers read reasoning_effort.
                    ...(effort ? { reasoning_effort: effort, reasoning: { effort } } : {}),
                  } as ChatCompletionCreateParamsStreaming,
                  { signal: req.signal },
                ),
              );
      }
    } catch (err) {
      // Surface upstream failures (bad key, unknown model, server not running) as an HTTP error.
      const e = err as { status?: number; message?: string };
      console.error(err);
      // Text-only models reject image parts with a 4xx; tell the user how to fix it.
      const imageHint =
        hasImages && e.status && e.status >= 400 && e.status < 500
          ? "（当前模型可能不支持图片输入，请在 Settings 中改用支持视觉的模型，如 GPT-4o、Qwen-VL、Claude 等。）"
          : "";
      return Response.json(
        { error: { message: `${backendName}: ${e.message ?? "upstream error"}${imageHint}` } },
        { status: e.status ?? 502 },
      );
    }

    // Relay the Responses events as SSE; the client parses them with openAIResponsesAdapter().
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const event of events) {
            // response.created, .in_progress and .completed each repeat the whole system prompt
            // (about 58 KB) and the account's safety_identifier; the page needs neither.
            const response = (event as { response?: Record<string, unknown> }).response;
            if (response) {
              delete response.instructions;
              delete response.safety_identifier;
            }
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            // The browser adapter ignores response.incomplete (the output cap was hit), so say so.
            if ((event as { type?: string }).type === "response.incomplete") {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message: "The answer was cut off. Try a shorter request." })}\n\n`));
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`));
        } finally {
          controller.close();
        }
      },
    });

    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
    });
  }
}
