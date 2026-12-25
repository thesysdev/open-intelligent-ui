import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Regression tests for the thread-scoped runs patch in
// scripts/patch-openui.mjs. They load the patched store region straight out of
// node_modules and drive it with a tiny store and controllable stream, so the
// real shipped code is what gets exercised.

type MockMessage = { id: string; role: string; content?: string; toolCalls?: unknown[] };
type Callbacks = {
  createMessage: (message: MockMessage) => void;
  updateMessage: (message: MockMessage) => void;
  markToolExecuting: (id: string) => void;
  clearToolExecuting: (id: string) => void;
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIST_FILE = path.join(ROOT, "node_modules/@openuidev/react-headless/dist/index.mjs");

function loadStoreFactory() {
  const source = fs.readFileSync(DIST_FILE, "utf8");
  const start = source.indexOf("//#region src/store/createChatStore.ts");
  const end = source.indexOf("//#region src/store/createDetailedViewStore.ts");
  if (start === -1 || end === -1) throw new Error("createChatStore region not found in react-headless");
  const region = source.slice(start, end);
  if (!region.includes("[open-intelligent-ui] thread-scoped runs")) {
    throw new Error("react-headless is not patched: run `node scripts/patch-openui.mjs` first");
  }

  // Minimal zustand-shaped store: set merges partials (object or updater).
  const createStore = () => (initializer: (set: (partial: unknown) => void, get: () => any) => any) => {
    let state: any;
    const set = (partial: unknown) => {
      const next = typeof partial === "function" ? (partial as (s: any) => object)(state) : partial;
      state = { ...state, ...(next as object) };
    };
    const get = () => state;
    state = initializer(set, get);
    return { getState: get };
  };
  const subscribeWithSelector = (initializer: unknown) => initializer;
  const noop = () => {};
  const observability = Object.assign(noop, { info: noop, error: noop });
  const buildObservabilityErrorDetail = async () => ({});
  const getResponseErrorMessage = async () => "request failed";
  let processStreamedMessage: (args: any) => Promise<void> = async () => {};

  const factory = new Function(
    "createStore",
    "subscribeWithSelector",
    "observability",
    "levelForStatus",
    "buildObservabilityErrorDetail",
    "getResponseErrorMessage",
    "processStreamedMessage",
    `${region}\nreturn { createChatStore };`,
  ) as (...args: unknown[]) => { createChatStore: (configRef: { current: any }) => any };
  const { createChatStore } = factory(
    createStore,
    subscribeWithSelector,
    observability,
    () => "info",
    buildObservabilityErrorDetail,
    getResponseErrorMessage,
    (args: any) => processStreamedMessage(args),
  );

  return {
    createChatStore,
    setStream(fn: (args: any) => Promise<void>) {
      processStreamedMessage = fn;
    },
  };
}

type Run = {
  threadId: string;
  signal: AbortSignal;
  createMessage: (message: MockMessage) => void;
  updateMessage: (message: MockMessage) => void;
  markToolExecuting: (id: string) => void;
  clearToolExecuting: (id: string) => void;
  finish: () => void;
  fail: (error: unknown) => void;
};

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function createHarness(initialMessages: Record<string, MockMessage[]>) {
  const loader = loadStoreFactory();
  const runs: Run[] = [];
  const saved: Array<{ threadId: string; messages: MockMessage[] }> = [];
  const stored = new Map<string, MockMessage[]>(Object.entries(initialMessages));

  const threads = Object.keys(initialMessages).map((id) => ({ id, title: id, createdAt: "2026-01-01T00:00:00.000Z" }));
  const storage = {
    thread: {
      async listThreads() {
        return { threads };
      },
      async createThread(firstMessage: MockMessage) {
        const thread = { id: `new-${threads.length}`, title: "new", createdAt: new Date().toISOString() };
        threads.unshift(thread);
        stored.set(thread.id, [firstMessage]);
        return thread;
      },
      async getMessages(id: string) {
        return stored.get(id) ?? [];
      },
      async updateThread(thread: unknown) {
        return thread;
      },
      async deleteThread(id: string) {
        stored.delete(id);
      },
      saveMessages(id: string, messages: MockMessage[]) {
        stored.set(id, messages);
        saved.push({ threadId: id, messages });
      },
    },
  };
  const llm = {
    streamProtocol: {},
    async send({ threadId, signal }: { threadId: string; signal: AbortSignal }) {
      return { ok: true, status: 200, threadId, signal };
    },
  };

  loader.setStream(
    ({ response, createMessage, updateMessage, markToolExecuting, clearToolExecuting }) =>
      new Promise<void>((resolve, reject) => {
        runs.push({
          threadId: response.threadId,
          signal: response.signal,
          createMessage,
          updateMessage,
          markToolExecuting,
          clearToolExecuting,
          finish: resolve,
          fail: reject,
        });
      }),
  );

  const store = loader.createChatStore({ current: { storage, llm } });
  const state = () => store.getState() as any;

  return { state, runs, saved, stored, threads };
}

describe("thread-scoped runs patch", () => {
  it("keeps the run alive across a thread switch and restores the live buffer", async () => {
    const { state, runs, saved } = createHarness({
      a: [{ id: "a0", role: "user", content: "old question" }],
      b: [{ id: "b0", role: "user", content: "other chat" }],
    });

    state().selectThread("a");
    await tick();
    expect(state().selectedThreadId).toBe("a");

    const sending = state().processMessage({ role: "user", content: "hello" });
    await tick();
    expect(runs).toHaveLength(1);
    expect(state().isRunning).toBe(true);

    // Switch away while answering: the request must not be aborted.
    state().selectThread("b");
    await tick();
    expect(runs[0]!.signal.aborted).toBe(false);
    expect(state().selectedThreadId).toBe("b");
    expect(state().isRunning).toBe(false);
    expect(state().messages.map((m: MockMessage) => m.id)).toEqual(["b0"]);

    // Stream updates land on thread a's background buffer, not on visible b.
    runs[0]!.createMessage({ id: "a1", role: "assistant", content: "" });
    runs[0]!.updateMessage({ id: "a1", role: "assistant", content: "partial" });
    expect(state().messages.map((m: MockMessage) => m.id)).toEqual(["b0"]);
    expect(state()._runs.a.messages.at(-1)).toMatchObject({ id: "a1", content: "partial" });
    // The partial answer was persisted when leaving the thread.
    expect(saved.some((entry) => entry.threadId === "a")).toBe(true);

    // Switching back resumes the live run and its Stop affordance.
    state().selectThread("a");
    await tick();
    expect(state().selectedThreadId).toBe("a");
    expect(state().isRunning).toBe(true);
    expect(state().messages.map((m: MockMessage) => m.id)).toEqual(["a0", expect.any(String), "a1"]);
    expect(state().messages.at(-1)).toMatchObject({ id: "a1", content: "partial" });

    runs[0]!.updateMessage({ id: "a1", role: "assistant", content: "final" });
    runs[0]!.finish();
    await sending;
    expect(state().isRunning).toBe(false);
    expect(state().messages.at(-1)).toMatchObject({ id: "a1", content: "final" });
  });

  it("persists and reloads an answer that finishes while another thread is open", async () => {
    const { state, runs, saved } = createHarness({
      a: [{ id: "a0", role: "user", content: "old question" }],
      b: [{ id: "b0", role: "user", content: "other chat" }],
    });

    state().selectThread("a");
    await tick();
    const sending = state().processMessage({ role: "user", content: "hello" });
    await tick();
    state().selectThread("b");
    await tick();

    runs[0]!.createMessage({ id: "a1", role: "assistant", content: "" });
    runs[0]!.updateMessage({ id: "a1", role: "assistant", content: "background answer" });
    runs[0]!.finish();
    await sending;

    expect(state().selectedThreadId).toBe("b");
    expect(state().isRunning).toBe(false);
    expect(state().messages.map((m: MockMessage) => m.id)).toEqual(["b0"]);
    expect(state()._runs.a).toBeUndefined();
    expect(saved.at(-1)?.messages.at(-1)).toMatchObject({ id: "a1", content: "background answer" });

    state().selectThread("a");
    await tick();
    expect(state().isRunning).toBe(false);
    expect(state().messages.at(-1)).toMatchObject({ id: "a1", content: "background answer" });
  });

  it("cancels only the selected thread's run", async () => {
    const { state, runs } = createHarness({
      a: [{ id: "a0", role: "user", content: "a" }],
      b: [{ id: "b0", role: "user", content: "b" }],
    });

    state().selectThread("a");
    await tick();
    const sendA = state().processMessage({ role: "user", content: "hello a" });
    await tick();

    state().selectThread("b");
    await tick();
    const sendB = state().processMessage({ role: "user", content: "hello b" });
    await tick();
    expect(runs).toHaveLength(2);

    state().cancelMessage();
    expect(runs[1]!.signal.aborted).toBe(true);
    expect(runs[0]!.signal.aborted).toBe(false);
    runs[1]!.fail(new Error("aborted"));
    await sendB;
    expect(state().isRunning).toBe(false);
    expect(state().threadError).toBeNull();

    // Returning to a still needs its own Stop to work.
    state().selectThread("a");
    await tick();
    expect(state().isRunning).toBe(true);
    state().cancelMessage();
    expect(runs[0]!.signal.aborted).toBe(true);
    runs[0]!.fail(new Error("aborted"));
    await sendA;
    expect(state().isRunning).toBe(false);
  });

  it("aborts a background run when its thread is deleted", async () => {
    const { state, runs, stored } = createHarness({
      a: [{ id: "a0", role: "user", content: "a" }],
      b: [{ id: "b0", role: "user", content: "b" }],
    });

    state().selectThread("a");
    await tick();
    const sendA = state().processMessage({ role: "user", content: "hello" });
    await tick();
    state().selectThread("b");
    await tick();

    state().deleteThread("a");
    await tick();
    expect(runs[0]!.signal.aborted).toBe(true);
    runs[0]!.fail(new Error("aborted"));
    await sendA;
    expect(state()._runs.a).toBeUndefined();
    expect(stored.has("a")).toBe(false);
  });

  it("shows a background failure when the thread is opened again", async () => {
    const { state, runs } = createHarness({
      a: [{ id: "a0", role: "user", content: "a" }],
      b: [{ id: "b0", role: "user", content: "b" }],
    });

    state().selectThread("a");
    await tick();
    const sending = state().processMessage({ role: "user", content: "hello" });
    await tick();
    state().selectThread("b");
    await tick();

    runs[0]!.fail(new Error("upstream exploded"));
    await sending;
    expect(state().threadError).toBeNull();

    state().selectThread("a");
    await tick();
    expect(state().threadError?.message).toBe("upstream exploded");
  });
});
