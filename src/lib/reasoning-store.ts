"use client";

import { useSyncExternalStore } from "react";

// Live chain-of-thought text streamed by the model, kept per thread.
// The stream adapter appends deltas (batched per animation frame) and the
// Working indicator / thinking block subscribe with useReasoning().

export type ReasoningPhase = "thinking" | "answering" | "done";

export type ReasoningSnapshot = {
  /** Everything the model has thought so far for the current run. */
  text: string;
  /** `thinking` until the visible answer starts, then `answering`, then `done`. */
  phase: ReasoningPhase;
  startedAt: number;
  endedAt: number | null;
};

const MAX_TEXT_CHARS = 200_000;
const MAX_THREADS = 40;

const snapshots = new Map<string, ReasoningSnapshot>();
const pending = new Map<string, string>();
const listeners = new Set<() => void>();
let frameHandle: number | null = null;
let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

function emit() {
  for (const listener of listeners) listener();
}

function flush() {
  if (typeof cancelAnimationFrame === "function" && frameHandle !== null) {
    cancelAnimationFrame(frameHandle);
    frameHandle = null;
  }
  if (timeoutHandle !== null) {
    clearTimeout(timeoutHandle);
    timeoutHandle = null;
  }
  if (pending.size === 0) return;
  let changed = false;
  for (const [threadId, extra] of pending) {
    if (!extra) continue;
    const current = snapshots.get(threadId);
    if (!current) continue;
    const text = current.text + extra;
    snapshots.set(threadId, {
      ...current,
      text: text.length > MAX_TEXT_CHARS ? text.slice(-MAX_TEXT_CHARS) : text,
    });
    changed = true;
  }
  pending.clear();
  if (changed) emit();
}

function schedule() {
  if (frameHandle !== null || timeoutHandle !== null) return;
  if (typeof requestAnimationFrame === "function") {
    frameHandle = requestAnimationFrame(() => {
      frameHandle = null;
      flush();
    });
  } else {
    timeoutHandle = setTimeout(() => {
      timeoutHandle = null;
      flush();
    }, 20);
  }
}

function prune() {
  for (const id of snapshots.keys()) {
    if (snapshots.size <= MAX_THREADS) break;
    snapshots.delete(id);
    pending.delete(id);
  }
}

export const reasoning = {
  /** Start a fresh run for this thread (called right before the request is sent). */
  begin(threadId: string) {
    pending.delete(threadId);
    snapshots.delete(threadId);
    prune();
    snapshots.set(threadId, { text: "", phase: "thinking", startedAt: Date.now(), endedAt: null });
    emit();
  },

  /** Append a reasoning delta. Updates are coalesced to one notification per frame. */
  append(threadId: string, delta: string) {
    if (!delta) return;
    if (!snapshots.has(threadId)) {
      prune();
      snapshots.set(threadId, { text: "", phase: "thinking", startedAt: Date.now(), endedAt: null });
      emit();
    }
    pending.set(threadId, (pending.get(threadId) ?? "") + delta);
    schedule();
  },

  /** The visible answer has started streaming. */
  markAnswering(threadId: string) {
    flush();
    const current = snapshots.get(threadId);
    if (!current || current.phase !== "thinking") return;
    snapshots.set(threadId, { ...current, phase: "answering" });
    emit();
  },

  /** The run ended (completed, failed, cancelled or aborted). */
  finish(threadId: string) {
    flush();
    const current = snapshots.get(threadId);
    if (!current || current.phase === "done") return;
    snapshots.set(threadId, { ...current, phase: "done", endedAt: Date.now() });
    emit();
  },

  get(threadId: string | null | undefined): ReasoningSnapshot | null {
    if (!threadId) return null;
    return snapshots.get(threadId) ?? null;
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** React binding for the reasoning of a thread (null when there is none). */
export function useReasoning(threadId: string | null | undefined): ReasoningSnapshot | null {
  return useSyncExternalStore(
    reasoning.subscribe,
    () => reasoning.get(threadId),
    () => null,
  );
}
