"use client";

import { Brain, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReasoningSnapshot } from "@/lib/reasoning-store";
import { useLocale } from "@/lib/locale-context";
import "./working.css";

// Collapsible chain-of-thought card shown above the answer it produced.
// While the model is still thinking it stays open and streams live; once the
// answer begins (or the run finishes) it folds to a one-line summary the user
// can reopen.

function formatDuration(ms: number) {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest.toString().padStart(2, "0")}s`;
}

export function ThinkingBlock({ thought, live }: { thought: ReasoningSnapshot; live: boolean }) {
  const { locale, t } = useLocale();
  // null = follow the automatic open/closed state; boolean = the user chose.
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const text = thought.text;
  const thinking = thought.phase === "thinking";
  const open = manualOpen ?? thinking;

  // A fresh run (new startedAt) clears any manual toggle from the previous one.
  useEffect(() => {
    setManualOpen(null);
  }, [thought.startedAt]);

  // Follow the newest tokens while expanded and live.
  useEffect(() => {
    if (!open || !live) return;
    const element = bodyRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [text, open, live]);

  const durationMs = (thought.endedAt ?? (live ? Date.now() : thought.startedAt)) - thought.startedAt;
  const label = live
    ? thinking
      ? t("thinking.thinking")
      : t("thinking.process")
    : t("thinking.thoughtFor", { duration: formatDuration(durationMs) });
  const charCount = text.trim().length;

  return (
    <div className={`thinking-block${live ? " thinking-block--live" : ""}${open ? " thinking-block--open" : ""}`}>
      <button
        type="button"
        className="thinking-block__toggle"
        aria-expanded={open}
        onClick={() => setManualOpen(!open)}
      >
        <span className="thinking-block__icon" aria-hidden="true">
          <Brain size={14} />
        </span>
        <span className={`thinking-block__label${live && thinking ? " thinking-block__label--live" : ""}`}>{label}</span>
        {charCount > 0 ? (
          <span className="thinking-block__meta">
            {t("thinking.chars", { count: charCount.toLocaleString(locale === "zh" ? "zh-CN" : "en") })}
          </span>
        ) : null}
        <ChevronRight size={14} className="thinking-block__chevron" aria-hidden="true" />
      </button>
      <div className="thinking-block__collapse" inert={!open}>
        <div className="thinking-block__collapse-inner">
          <div className="thinking-block__body" ref={bodyRef}>
            {text}
          </div>
        </div>
      </div>
    </div>
  );
}
