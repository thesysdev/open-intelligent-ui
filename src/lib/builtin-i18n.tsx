"use client";

import { useEffect, useLayoutEffect } from "react";
import { BUILTIN_ZH } from "./builtin-messages";
import { useLocale } from "./locale-context";

// The OpenUI packages ship fixed English copy for their chrome (sidebar,
// thread list, dialogs, tool rows, charts, code blocks...). They don't expose
// labels for most of it, and many of those components are memoized, so instead
// of remounting the chat on a language change we translate the rendered DOM:
// while Chinese is active, matching text nodes and aria/title/placeholder
// attributes are rewritten in place. React leaves unchanged text alone on
// re-render, and a MutationObserver catches new or updated nodes.

const BASE_SKIP = [
  "code",
  "pre",
  "kbd",
  "samp",
  "script",
  "style",
  "textarea",
  "svg",
  ".openui-genui-user-message",
  ".openui-shell-thread-message-user",
  ".openui-agent-thread-message-user",
  ".openui-agent-thread-button-label",
  // User-named folders (e.g. one literally called "History") must stay as typed.
  ".chat-folder-user-text",
  ".openui-agent-history-menu__title",
  ".openui-agent-thread-header__title",
  ".openui-agent-thread-header__title-text",
  ".openui-tool-call__content",
  ".openui-tool-code-block__code",
  ".openui-tool-call__sources",
].join(", ");

// Model/user prose keeps its own language; built-in UI chrome inside generated
// cards (code headers, chart empty states, flashcard hints...) still translates.
const TEXT_SKIP = [
  BASE_SKIP,
  ".openui-intelligent-markdown",
  ".openui-markdown-renderer",
  ".openui-inline-markdown-renderer",
  ".openui-text-content",
  ".openui-text-block",
  ".openui-intelligent-text",
  ".openui-intelligent-title",
  ".openui-intelligent-caption",
  ".openui-intelligent-quote",
  ".openui-intelligent-list",
  ".openui-intelligent-link",
  ".openui-intelligent-badge",
  ".openui-intelligent-button",
  ".openui-intelligent-field",
  ".openui-intelligent-form",
  ".openui-intelligent-photo",
  ".openui-table-cell",
  ".openui-table-head-label",
  ".openui-list-item",
  ".openui-entity-list-row",
  ".openui-chips",
  ".openui-radio-item",
  ".openui-check-box-item",
  ".openui-switch-item",
  ".openui-tag",
  ".openui-card-header",
].join(", ");

const ATTRS = ["aria-label", "title", "placeholder", "alt"] as const;
const TOOL_CONTEXT = ".openui-tool-call, .openui-behind-the-scenes";

const textOriginals = new WeakMap<Text, string>();
const attrOriginals = new WeakMap<Element, Record<string, string>>();

function zhFor(trimmed: string, el: Element): string | null {
  const exact = BUILTIN_ZH[trimmed];
  if (exact !== undefined) return exact;

  const noResults = /^No results found for "(.+)"$/.exec(trimmed);
  if (noResults) return `未找到“${noResults[1]}”的结果`;
  const firstDraft = /^Ready to create your first (.+)\?$/.exec(trimmed);
  if (firstDraft) return `准备好创建你的第一个 ${firstDraft[1]} 了吗？`;

  if (!el.closest(TOOL_CONTEXT)) return null;

  const using = /^Using (.+)$/.exec(trimmed);
  if (using) return `正在使用 ${using[1]}`;
  const used = /^Used (.+)$/.exec(trimmed);
  if (used) return `已使用 ${used[1]}`;
  const behindFailed = /^Behind the scenes · (\d+) failed$/.exec(trimmed);
  if (behindFailed) return `幕后过程 · ${behindFailed[1]} 个失败`;
  const calling = /^Calling the (.+) tool$/.exec(trimmed);
  if (calling) return `正在调用 ${calling[1]} 工具`;
  const called = /^Called the (.+) tool$/.exec(trimmed);
  if (called) return `已调用 ${called[1]} 工具`;
  const failed = /^(.+) failed$/.exec(trimmed);
  if (failed) return `${failed[1]} 失败`;
  if (trimmed === "tool") return "工具";
  return null;
}

function preserveWhitespace(original: string, replacement: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(original);
  if (!match) return replacement;
  return `${match[1]}${replacement}${match[3]}`;
}

function applyText(node: Text, translate: boolean) {
  const parent = node.parentElement;
  if (!parent || parent.closest(TEXT_SKIP)) return;

  const current = node.nodeValue ?? "";
  if (!current.trim()) return;

  let original = textOriginals.get(node);
  if (original === undefined) {
    original = current;
    textOriginals.set(node, original);
  } else if (current !== original) {
    // A re-render replaced the text: keep the new English as the original
    // unless it is our own translation of the previous original.
    const previousZh = zhFor(original.trim(), parent);
    const expected = previousZh !== null ? preserveWhitespace(original, previousZh) : original;
    if (current !== expected) {
      original = current;
      textOriginals.set(node, original);
    }
  }

  const zh = zhFor(original.trim(), parent);
  const target = translate && zh !== null ? preserveWhitespace(original, zh) : original;
  if (current !== target) node.nodeValue = target;
}

function applyAttr(el: Element, attr: string, translate: boolean) {
  if (el.closest(BASE_SKIP)) return;
  const current = el.getAttribute(attr);
  if (current === null || !current.trim()) return;

  let originals = attrOriginals.get(el);
  if (!originals) {
    originals = {};
    attrOriginals.set(el, originals);
  }

  let original = originals[attr];
  if (original === undefined) {
    original = current;
    originals[attr] = original;
  } else if (current !== original) {
    const previousZh = zhFor(original.trim(), el);
    const expected = previousZh !== null ? preserveWhitespace(original, previousZh) : original;
    if (current !== expected) {
      original = current;
      originals[attr] = original;
    }
  }

  const zh = zhFor(original.trim(), el);
  const target = translate && zh !== null ? preserveWhitespace(original, zh) : original;
  if (current !== target) el.setAttribute(attr, target);
}

function scanSubtree(root: Node, translate: boolean) {
  if (root.nodeType === Node.TEXT_NODE) {
    applyText(root as Text, translate);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

  const element = root as Element;
  if (element.closest?.(BASE_SKIP)) return;

  for (const attr of ATTRS) applyAttr(element, attr, translate);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    applyText(node as Text, translate);
    node = walker.nextNode();
  }

  for (const child of Array.from(element.querySelectorAll?.(`[${ATTRS.join("], [")}]`) ?? [])) {
    for (const attr of ATTRS) applyAttr(child, attr, translate);
  }
}

function fullScan(translate: boolean) {
  if (typeof document === "undefined" || !document.body) return;
  scanSubtree(document.body, translate);
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Keeps the OpenUI packages' built-in copy in sync with the selected locale. */
export function BuiltinI18n() {
  const { locale } = useLocale();

  useIsomorphicLayoutEffect(() => {
    const translate = locale === "zh";
    fullScan(translate);
    if (!translate) return;

    let frame = 0;
    const pending = new Set<Node>();
    const pendingAttrs = new Set<Element>();

    const flush = () => {
      frame = 0;
      for (const node of pending) {
        if (node.isConnected) applyText(node as Text, true);
      }
      pending.clear();
      for (const el of pendingAttrs) {
        if (!el.isConnected) continue;
        for (const attr of ATTRS) applyAttr(el, attr, true);
      }
      pendingAttrs.clear();
    };

    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(flush);
    };

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "childList") {
          record.addedNodes.forEach((node) => {
            if (node.nodeType === Node.TEXT_NODE) {
              pending.add(node);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
              // New subtrees are handled by walking them on flush; queue the
              // element as an attribute target and walk its text immediately.
              const el = node as Element;
              if (!el.closest(BASE_SKIP)) {
                for (const attr of ATTRS) applyAttr(el, attr, true);
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                let text = walker.nextNode();
                while (text) {
                  pending.add(text);
                  text = walker.nextNode();
                }
                el.querySelectorAll(`[${ATTRS.join("], [")}]`).forEach((child) => {
                  for (const attr of ATTRS) applyAttr(child, attr, true);
                });
              }
            }
          });
        } else if (record.type === "characterData") {
          if (record.target.nodeType === Node.TEXT_NODE) pending.add(record.target);
        } else if (record.type === "attributes") {
          pendingAttrs.add(record.target as Element);
        }
      }
      if (pending.size > 0 || pendingAttrs.size > 0) schedule();
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });

    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [locale]);

  return null;
}

export default BuiltinI18n;
