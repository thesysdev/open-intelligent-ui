"use client";

import { useThread, useThreadList, type AssistantMessage } from "@openuidev/react-headless";
import { MarkDownRenderer } from "@openuidev/react-ui";
import { createStreamingParser } from "@openuidev/lang-core";
import {
  BuiltinActionType,
  Renderer,
  buildMessage,
  parseMessage,
  type ActionEvent,
  type Library,
  type OpenUIError,
} from "@openuidev/react-lang";
import { useCallback, useMemo } from "react";
import { repairProgram } from "@/lib/program-repair";
import { ThinkingBlock } from "@/lib/components/thinking-block";
import { useReasoning } from "@/lib/reasoning-store";

// The built-in GenUIAssistantMessage renders an assistant message's OpenUI Lang
// with <Renderer> and saves the page state into the message's context. This is
// the same component with one addition: before rendering (and before saving)
// the program goes through repairProgram(), which fixes a few mistakes the
// model makes that otherwise leave a generated quiz or game stuck.
// The package does not export its message component, so the state handling
// below mirrors it.

/** parseMessage, plus the older stored XML form `<content>…</content><context>…</context>`. */
function readMessage(raw: string, streaming: boolean) {
  const parsed = parseMessage(raw, { streaming });
  if (raw.includes("]]>openui:")) return parsed;
  let content = parsed.content;
  let context: unknown = parsed.context;
  const contextMatch = content.match(/<context>([\s\S]*)<\/context>\s*$/);
  if (contextMatch) {
    content = content.slice(0, contextMatch.index).trimEnd();
    try {
      context = JSON.parse(contextMatch[1]!);
    } catch {
      context = contextMatch[1];
    }
  }
  content = content.match(/^<content[^>]*>([\s\S]*)<\/content>\s*$/)?.[1] ?? content;
  return { ...parsed, content, context };
}

/** The stored user turn for a continue_conversation action (same shape as the package builds). */
function buildActionUserMessage(event: ActionEvent): string {
  const messageCtx: unknown[] = [`User clicked: ${event.humanFriendlyMessage}`];
  const actionContext = event.params?.["context"];
  if (event.formState || actionContext !== undefined) messageCtx.push(event.formState ?? {});
  if (actionContext !== undefined) messageCtx.push(actionContext);
  const built = buildMessage({ content: event.humanFriendlyMessage, context: messageCtx });
  return event.humanFriendlyMessage ? built : built.slice(built.indexOf("\n") + 1);
}

function lastAssistantMessageId(messages: { role: string; id: string }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === "assistant") return message.id;
    if (message.role === "user") return null;
  }
  return null;
}

// The package reports parser diagnostics with console.error, and Next.js's dev
// overlay covers the page for them even when the page still renders. Keep the
// diagnostics in the console at warning level instead.
function reportRendererErrors(errors: OpenUIError[]) {
  if (errors.length === 0) return;
  console.warn(
    `[openui] Rendered with ${errors.length} issue${errors.length === 1 ? "" : "s"}:\n` +
      errors
        .map((error) => {
          // The message already carries the JSON pointer (`field "/color"`);
          // prefix the component when available so the offending call is obvious.
          const owner = error.component ? `[${error.component}${error.path ? ` ${error.path}` : ""}] ` : "";
          return `  - ${error.source}/${error.code}: ${owner}${error.message}`;
        })
        .join("\n"),
  );
}

export function RepairedAssistantMessage({
  message,
  library,
  onAction,
}: {
  message: AssistantMessage;
  library: Library;
  /** Receives the actions the chat does not handle itself, such as form actions. */
  onAction?: (event: ActionEvent) => void;
}) {
  const messages = useThread((s) => s.messages);
  const isRunning = useThread((s) => s.isRunning);
  const processMessage = useThread((s) => s.processMessage);
  const updateMessage = useThread((s) => s.updateMessage);
  const threadId = useThreadList((s) => s.selectedThreadId);
  const thought = useReasoning(threadId);

  const lastAssistantId = useMemo(() => lastAssistantMessageId(messages), [messages]);
  const isStreaming = isRunning && lastAssistantId === message.id;
  // Only the latest answer of this turn carries its chain of thought; it
  // disappears naturally when a new user message starts the next turn.
  const showThought = thought !== null && thought.text.trim().length > 0 && lastAssistantId === message.id;

  // Strip the marker lines, separate any persisted page state, and repair the
  // program once it is complete (not while it is still arriving token by token).
  // A finished answer that is not OpenUI Lang (the model sometimes replies with
  // plain prose) would leave the Renderer with nothing to draw; `parsed` is false
  // then so the answer is shown as markdown instead of a blank area.
  const schema = useMemo(() => library.toJSONSchema(), [library]);
  const { content, context, attributes, parsed } = useMemo(() => {
    if (!message.content) return { content: null, context: null, attributes: {}, parsed: true };
    const result = readMessage(message.content, isStreaming);
    const content = isStreaming ? result.content : repairProgram(result.content);
    let parsed = true;
    if (!isStreaming && content) {
      try {
        const program = createStreamingParser(schema, library.root).set(content, true);
        parsed =
          (program.meta?.statementCount ?? 0) > 0 && (program.root != null || program.rootExpression != null);
      } catch {
        parsed = false;
      }
    }
    return { content, context: result.context, attributes: result.attributes, parsed };
  }, [message.content, isStreaming, schema, library.root]);

  const initialState = useMemo(() => {
    let state: Record<string, unknown> | undefined;
    if (Array.isArray(context) && typeof context[0] === "object" && context[0] !== null) {
      state = context[0] as Record<string, unknown>;
    } else if (context && typeof context === "object" && !Array.isArray(context)) {
      state = context as Record<string, unknown>;
    }
    if (!state || !content) return state;
    // A broken page can save null over a list or object default (a failed
    // @Append, for example), after which every action on it stays null. Fall
    // back to the declared default for those keys when the page loads.
    try {
      const declarations =
        createStreamingParser(library.toJSONSchema(), library.root).set(content, true).stateDeclarations ?? {};
      const sanitized = { ...state };
      for (const [key, fallback] of Object.entries(declarations)) {
        if (sanitized[key] === null && fallback !== null && typeof fallback === "object") {
          sanitized[key] = fallback;
        }
      }
      return sanitized;
    } catch {
      return state;
    }
  }, [context, content, library]);

  // Persist the page state in the message context, keeping the content attributes.
  const handleStateUpdate = useCallback(
    (state: Record<string, unknown>) => {
      const hasState = Object.keys(state).length > 0;
      const fullMessage = buildMessage({
        content: content ?? "",
        attributes,
        context: hasState ? [state] : undefined,
      });
      updateMessage({ ...message, content: fullMessage });
    },
    [updateMessage, message, content, attributes],
  );

  const handleAction = useCallback(
    (event: ActionEvent) => {
      if (event.type === BuiltinActionType.ContinueConversation) {
        processMessage({ role: "user", content: buildActionUserMessage(event) });
      } else if (event.type === BuiltinActionType.OpenUrl) {
        const url = event.params?.["url"] as string | undefined;
        if (typeof window !== "undefined" && url) window.open(url, "_blank");
      } else {
        onAction?.(event);
      }
    },
    [processMessage, onAction],
  );

  return (
    <div className="openui-shell-thread-message-assistant openui-shell-thread-message-assistant--without-logo">
      <div className="openui-shell-thread-message-assistant__content">
        {showThought && thought ? <ThinkingBlock thought={thought} live={isStreaming} /> : null}
        {content ? (
          parsed ? (
            <Renderer
              response={content}
              library={library}
              isStreaming={isStreaming}
              onAction={handleAction}
              onStateUpdate={handleStateUpdate}
              onError={reportRendererErrors}
              initialState={initialState}
            />
          ) : (
            <MarkDownRenderer
              textMarkdown={content}
              className="openui-agent-thread-message-assistant__text"
            />
          )
        ) : null}
      </div>
    </div>
  );
}

export default RepairedAssistantMessage;
