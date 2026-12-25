// Patches @openuidev/react-headless's chat store so that switching threads does
// not cancel an in-flight generation.
//
// Upstream's createChatStore keeps a single `messages` array for the selected
// thread and calls `cancelMessage()` from `selectThread` / `switchToNewThread`.
// That makes switching chats mid-answer abort the request and lose the reply.
//
// This script replaces the store region in both the ESM and CJS builds with a
// thread-scoped version:
//   - a run belongs to its origin thread; if the user switches away, the live
//     messages move to `_runs[threadId]` and keep streaming in the background;
//   - switching back restores that live buffer (and the Stop button);
//   - the top-level `messages` / `isRunning` / `_abortController` fields keep
//     describing the selected thread, so the UI needs no changes;
//   - finished background runs are persisted through the optional
//     `storage.thread.saveMessages(threadId, messages)` hook (our local storage
//     implements it);
//   - deleting a thread aborts its run, selected or background.
//
// Run it with `node scripts/patch-openui.mjs`. It is idempotent and also wired
// into postinstall / dev / build.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "node_modules", "@openuidev", "react-headless", "dist");
const START = "//#region src/store/createChatStore.ts";
const END = "//#region src/store/createDetailedViewStore.ts";
const PATCH_TAG = "// [open-intelligent-ui] thread-scoped runs";

const PATTERN = String.raw`//#region src/store/createChatStore.ts
` + PATCH_TAG + `
const mergeThreadList = (existing, incoming) => Array.from(new Map([...existing, ...incoming].map((t) => [t.id, t])).values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
const createChatStore = (configRef) => {
	const { storage } = configRef.current;
	const { thread: threadStorage } = storage;
	// Optional persistence hook for runs that finish off screen (our local storage
	// implements it). Without it a background answer stays in memory until the
	// thread is selected again and the app's own save effect runs.
	const persistMessages = (threadId, messages) => {
		try {
			if (typeof threadStorage.saveMessages === "function") threadStorage.saveMessages(threadId, messages);
		} catch {}
	};
	// The live run shown on screen, ready to be stashed when the user switches away.
	const takeLiveRun = (state) => state.isRunning && state._abortController && state.selectedThreadId ? {
		messages: state.messages,
		executingToolCallIds: state.executingToolCallIds,
		abortController: state._abortController,
		threadError: state.threadError
	} : null;
	return createStore()(subscribeWithSelector((set, get) => ({
		threads: [],
		isLoadingThreads: false,
		threadListError: null,
		selectedThreadId: null,
		hasMoreThreads: false,
		_nextCursor: void 0,
		messages: [],
		isRunning: false,
		isLoadingMessages: false,
		threadError: null,
		executingToolCallIds: /* @__PURE__ */ new Set(),
		_abortController: null,
		_runs: {},
		_threadErrors: {},
		_loadSeq: 0,
		loadThreads: () => {
			set({
				isLoadingThreads: true,
				threadListError: null
			});
			threadStorage.listThreads(void 0).then(({ threads = [], nextCursor }) => {
				set({
					threads,
					isLoadingThreads: false,
					_nextCursor: nextCursor,
					hasMoreThreads: nextCursor !== void 0
				});
			}).catch((e) => {
				set({
					isLoadingThreads: false,
					threadListError: e
				});
			});
		},
		loadMoreThreads: () => {
			const cursor = get()._nextCursor;
			if (cursor === void 0) return;
			threadStorage.listThreads(cursor).then(({ threads = [], nextCursor }) => {
				set((s) => ({
					threads: mergeThreadList(s.threads, threads),
					_nextCursor: nextCursor,
					hasMoreThreads: nextCursor !== void 0
				}));
			}).catch((e) => {
				set({ threadListError: e });
			});
		},
		switchToNewThread: () => {
			const state = get();
			const prev = state.selectedThreadId;
			const run = takeLiveRun(state);
			if (prev && run) {
				set((s) => ({ _runs: { ...s._runs, [prev]: run } }));
				persistMessages(prev, run.messages);
			}
			set((s) => ({
				_loadSeq: s._loadSeq + 1,
				selectedThreadId: null,
				messages: [],
				isRunning: false,
				_abortController: null,
				threadError: null,
				executingToolCallIds: /* @__PURE__ */ new Set(),
				isLoadingMessages: false
			}));
		},
		createThread: async (firstMessage) => {
			const thread = await threadStorage.createThread(firstMessage);
			set((s) => ({ threads: mergeThreadList(s.threads, [thread]) }));
			return thread;
		},
		selectThread: (threadId) => {
			const state = get();
			if (state.selectedThreadId === threadId) return;
			const prev = state.selectedThreadId;
			const run = takeLiveRun(state);
			if (prev && run) {
				set((s) => ({ _runs: { ...s._runs, [prev]: run } }));
				persistMessages(prev, run.messages);
			}
			const seq = state._loadSeq + 1;
			const stashed = get()._runs[threadId];
			const pendingError = get()._threadErrors[threadId] ?? null;
			if (pendingError) set((s) => {
				const errors = { ...s._threadErrors };
				delete errors[threadId];
				return { _threadErrors: errors };
			});
			if (stashed) {
				set((s) => {
					const runs = { ...s._runs };
					delete runs[threadId];
					return {
						_loadSeq: seq,
						_runs: runs,
						selectedThreadId: threadId,
						messages: stashed.messages,
						isRunning: true,
						_abortController: stashed.abortController,
						threadError: stashed.threadError ?? pendingError ?? null,
						executingToolCallIds: stashed.executingToolCallIds,
						isLoadingMessages: false
					};
				});
				return;
			}
			set({
				_loadSeq: seq,
				selectedThreadId: threadId,
				messages: [],
				isRunning: false,
				_abortController: null,
				isLoadingMessages: true,
				threadError: null,
				executingToolCallIds: /* @__PURE__ */ new Set()
			});
			threadStorage.getMessages(threadId).then((messages) => {
				const now = get();
				if (now._loadSeq !== seq || now.selectedThreadId !== threadId || now.isRunning) return;
				set({
					messages,
					isLoadingMessages: false,
					threadError: pendingError ?? null
				});
			}).catch((e) => {
				const now = get();
				if (now._loadSeq !== seq || now.selectedThreadId !== threadId) return;
				set({
					threadError: e,
					isLoadingMessages: false
				});
			});
		},
		updateThread: (thread) => {
			const setPending = (id, isPending) => set((s) => ({ threads: s.threads.map((t) => t.id === id ? {
				...t,
				isPending
			} : t) }));
			setPending(thread.id, true);
			threadStorage.updateThread(thread).then((updated) => {
				set((s) => ({ threads: s.threads.map((t) => t.id === updated.id ? updated : t) }));
			}).catch(() => setPending(thread.id, false));
		},
		deleteThread: (threadId) => {
			const state = get();
			if (state.selectedThreadId === threadId && state._abortController) state._abortController.abort();
			const background = state._runs[threadId];
			if (background && background.abortController) background.abortController.abort();
			if (background) set((s) => {
				const runs = { ...s._runs };
				delete runs[threadId];
				const errors = { ...s._threadErrors };
				delete errors[threadId];
				return {
					_runs: runs,
					_threadErrors: errors
				};
			});
			const setPending = (id, isPending) => set((s) => ({ threads: s.threads.map((t) => t.id === id ? {
				...t,
				isPending
			} : t) }));
			setPending(threadId, true);
			threadStorage.deleteThread(threadId).then(() => {
				const current = get();
				set({ threads: current.threads.filter((t) => t.id !== threadId) });
				if (current.selectedThreadId === threadId) current.switchToNewThread();
			}).catch(() => setPending(threadId, false));
		},
		processMessage: async (message) => {
			if (get().isRunning) return;
			const abortController = new AbortController();
			const optimisticMessage = {
				...message,
				id: crypto.randomUUID(),
				role: "user"
			};
			set({
				_abortController: abortController,
				isRunning: true,
				threadError: null,
				executingToolCallIds: /* @__PURE__ */ new Set()
			});
			set((s) => ({ messages: [...s.messages, optimisticMessage] }));
			let originThreadId = get().selectedThreadId;
			// Every stream update lands on the run's own thread: the visible fields
			// while it is selected, the background entry otherwise.
			const onOrigin = (updateSelected, updateBackground) => {
				const id = originThreadId;
				if (!id) return;
				if (get().selectedThreadId === id) updateSelected();
				else updateBackground(id);
			};
			const updateOriginMessages = (update) => onOrigin(() => set((s) => ({ messages: update(s.messages) })), (id) => set((s) => {
				const run = s._runs[id];
				if (!run) return {};
				return { _runs: { ...s._runs, [id]: { ...run, messages: update(run.messages) } } };
			}));
			const updateOriginExecuting = (update) => onOrigin(() => set((s) => {
				const next = update(s.executingToolCallIds);
				return next === s.executingToolCallIds ? {} : { executingToolCallIds: next };
			}), (id) => set((s) => {
				const run = s._runs[id];
				if (!run) return {};
				const next = update(run.executingToolCallIds);
				if (next === run.executingToolCallIds) return {};
				return { _runs: { ...s._runs, [id]: { ...run, executingToolCallIds: next } } };
			}));
			abortController.signal.addEventListener("abort", () => {
				onOrigin(() => set({
					_abortController: null,
					isRunning: false
				}), () => {});
			});
			try {
				let threadId = originThreadId;
				if (!threadId) {
					threadId = (await get().createThread(optimisticMessage)).id;
					originThreadId = threadId;
					set({ selectedThreadId: threadId });
				}
				const runId = crypto.randomUUID();
				observability.info({
					kind: "LLM:request",
					threadId,
					runId,
					userMessage: optimisticMessage
				});
				let response = null;
				try {
					response = await configRef.current.llm.send({
						threadId,
						messages: get().messages,
						signal: abortController.signal
					});
					observability(levelForStatus(response.status), {
						kind: response.ok ? "LLM:response" : "LLM:error",
						threadId,
						status: response.status,
						ok: response.ok,
						runId,
						...await buildObservabilityErrorDetail(response)
					});
					if (!response.ok) throw new Error(await getResponseErrorMessage(response));
				} catch (e) {
					observability.error({
						kind: "LLM:error",
						threadId,
						runId,
						error: e instanceof Error ? e : new Error(String(e))
					});
					throw e;
				}
				await processStreamedMessage({
					response,
					createMessage: (msg) => updateOriginMessages((list) => [...list, msg]),
					updateMessage: (msg) => updateOriginMessages((list) => list.map((m) => m.id === msg.id ? msg : m)),
					markToolExecuting: (id) => updateOriginExecuting((current) => current.has(id) ? current : new Set(current).add(id)),
					clearToolExecuting: (id) => updateOriginExecuting((current) => {
						if (!current.has(id)) return current;
						const next = new Set(current);
						next.delete(id);
						return next;
					}),
					adapter: configRef.current.llm.streamProtocol
				});
			} catch (e) {
				if (!abortController.signal.aborted) {
					const error = e instanceof Error ? e : new Error(String(e));
					onOrigin(() => set({ threadError: error }), (id) => set((s) => {
						const run = s._runs[id];
						if (!run) return { _threadErrors: { ...s._threadErrors, [id]: error } };
						return { _runs: { ...s._runs, [id]: { ...run, threadError: error } } };
					}));
				}
			} finally {
				const state = get();
				const id = originThreadId;
				const background = id ? state._runs[id] : void 0;
				if (id && background && state.selectedThreadId !== id) {
					// Finished off screen: persist the final messages; the error (if any)
					// surfaces when the user opens the thread.
					persistMessages(id, background.messages);
					set((s) => {
						const runs = { ...s._runs };
						delete runs[id];
						const error = background.threadError ?? s._threadErrors[id];
						return {
							_runs: runs,
							_threadErrors: error ? { ...s._threadErrors, [id]: error } : s._threadErrors
						};
					});
				} else if (id && !background && state.selectedThreadId !== id) {
					// The thread was deleted while running; its abort left nothing to update.
				} else {
					set({
						_abortController: null,
						isRunning: false,
						executingToolCallIds: /* @__PURE__ */ new Set()
					});
				}
			}
		},
		appendMessages: (...newMessages) => {
			set((s) => ({ messages: [...s.messages, ...newMessages] }));
		},
		updateMessage: (message) => {
			set((s) => ({ messages: s.messages.map((m) => m.id === message.id ? message : m) }));
		},
		setMessages: (messages) => {
			set({ messages });
		},
		deleteMessage: (messageId) => {
			set((s) => ({ messages: s.messages.filter((m) => m.id !== messageId) }));
		},
		cancelMessage: () => {
			get()._abortController?.abort();
		}
	})));
};
//#endregion
`;

// CommonJS build: same code, with the interop wrappers the bundler emitted.
function toCommonJs(code) {
  return code
    .replace(
      "return createStore()(subscribeWithSelector((set, get) => ({",
      "return (0, zustand.createStore)()((0, zustand_middleware.subscribeWithSelector)((set, get) => ({",
    )
    .replace("observability.info({", "_openuidev_observability.observability.info({")
    .replace("observability(levelForStatus(response.status), {", "(0, _openuidev_observability.observability)(levelForStatus(response.status), {")
    .replace("observability.error({", "_openuidev_observability.observability.error({");
}

let failed = false;
for (const [file, transform] of [
  ["index.mjs", (code) => code],
  ["index.cjs", toCommonJs],
]) {
  const target = path.join(DIST, file);
  if (!fs.existsSync(target)) {
    console.warn(`[patch-openui] ${file} not found at ${target}; skipped`);
    continue;
  }
  const source = fs.readFileSync(target, "utf8");
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    console.error(`[patch-openui] Could not find the createChatStore region in ${file}. The package changed; update scripts/patch-openui.mjs.`);
    failed = true;
    continue;
  }
  const next = source.slice(0, start) + transform(PATTERN) + source.slice(end);
  if (next === source) {
    console.log(`[patch-openui] ${file} already patched`);
  } else {
    fs.writeFileSync(target, next);
    console.log(`[patch-openui] patched ${file}`);
  }
}

// --- @openuidev/intelligent-ui-library: math in inline prose ---
//
// iui's Text/Caption/Title/Quote/List/Table/Markdown all render their inline
// text through `inline()` in markdownBlocks.{mjs,cjs}. That parser knows bold,
// italic, code and links, but not math, so LaTeX or Unicode formulas showed up
// raw. We let the app install a renderer on globalThis.__openuiMathInline; when
// present, inline() delegates to it (and falls back to the stock parser if not).
const IUI_MARKDOWN_FILES = [
  path.join(ROOT, "node_modules", "@openuidev", "intelligent-ui-library", "dist", "components", "Markdown", "markdownBlocks.mjs"),
  path.join(ROOT, "node_modules", "@openuidev", "intelligent-ui-library", "dist", "components", "Markdown", "markdownBlocks.cjs"),
];
const INLINE_SIGNATURE = 'function inline(text, key = "i") {';
const INLINE_HOOK = `${INLINE_SIGNATURE}
	const renderMath = globalThis.__openuiMathInline;
	if (typeof renderMath === "function") {
		const rendered = renderMath(text, key);
		if (rendered != null) return rendered;
	}`;

for (const target of IUI_MARKDOWN_FILES) {
  if (!fs.existsSync(target)) {
    console.warn(`[patch-openui] ${path.basename(target)} not found at ${target}; skipped`);
    continue;
  }
  const source = fs.readFileSync(target, "utf8");
  if (source.includes("globalThis.__openuiMathInline")) {
    console.log(`[patch-openui] iui/${path.basename(target)} already patched`);
    continue;
  }
  if (!source.includes(INLINE_SIGNATURE)) {
    console.error(`[patch-openui] Could not find inline() in iui/${path.basename(target)}. The package changed; update scripts/patch-openui.mjs.`);
    failed = true;
    continue;
  }
  fs.writeFileSync(target, source.replace(INLINE_SIGNATURE, INLINE_HOOK));
  console.log(`[patch-openui] patched iui/${path.basename(target)}`);
}

if (failed) process.exitCode = 1;
