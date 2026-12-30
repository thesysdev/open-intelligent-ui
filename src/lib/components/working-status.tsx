"use client";

import { useThread, useThreadList } from "@openuidev/react-headless";
import { Brain } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReasoning } from "@/lib/reasoning-store";
import { useLocale } from "@/lib/locale-context";
import type { MessageKey } from "@/lib/i18n";
import "./working.css";

// Sits in the composer slot right above the input while the selected thread is
// generating. Replaces the package's plain "Working" row with an animated
// indicator and, when the model streams a chain of thought, a live preview.

const HINT_KEYS: MessageKey[] = [
  "working.hint.understanding",
  "working.hint.connecting",
  "working.hint.shaping",
  "working.hint.finishing",
];
const HINT_INTERVAL_MS = 2600;

function formatElapsed(totalSeconds: number) {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

export function WorkingStatus() {
  const { t } = useLocale();
  const isRunning = useThread((s) => s.isRunning);
  const messages = useThread((s) => s.messages);
  const selectedThreadId = useThreadList((s) => s.selectedThreadId);
  const thought = useReasoning(selectedThreadId);

  const [elapsed, setElapsed] = useState(0);
  const [hintIndex, setHintIndex] = useState(0);
  const startedAtRef = useRef(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Elapsed seconds, pinned to the run's own start time so switching back to a
  // background thread still shows how long it has been going.
  useEffect(() => {
    if (!isRunning) {
      setElapsed(0);
      return;
    }
    startedAtRef.current = thought?.startedAt ?? Date.now();
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)));
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [isRunning, selectedThreadId, thought?.startedAt]);

  // Rotating status hints keep the indicator feeling alive during long waits.
  useEffect(() => {
    if (!isRunning) return;
    setHintIndex(0);
    const timer = window.setInterval(() => setHintIndex((index) => (index + 1) % HINT_KEYS.length), HINT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isRunning, selectedThreadId]);

  // Once the visible answer starts streaming, the thinking block in the message
  // takes over and the dock's preview can go away.
  const lastMessage = messages[messages.length - 1];
  const answerStarted = !!lastMessage && lastMessage.role !== "user";
  const thoughtText = thought?.text ?? "";
  const showThought = !answerStarted && thoughtText.trim().length > 0;

  // Follow the newest reasoning tokens.
  useEffect(() => {
    const element = bodyRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [thoughtText, showThought]);

  if (!isRunning) return null;

  return (
    <div className="working-status" role="status" aria-label={t("working.aria")}>
      <div className="working-status__bar">
        <span className="working-status__orb" aria-hidden="true">
          <span className="working-status__orb-ring" />
          <span className="working-status__orb-core" />
        </span>
        <span className="working-status__label" aria-hidden="true">
          {t("working.label")}
          <span className="working-status__dots">
            <i />
            <i />
            <i />
          </span>
        </span>
        <span className="working-status__hint" key={hintIndex} aria-hidden="true">
          {t(HINT_KEYS[hintIndex] ?? HINT_KEYS[0])}
        </span>
        <span className="working-status__elapsed" aria-hidden="true">
          {formatElapsed(elapsed)}
        </span>
      </div>
      {showThought ? (
        <div className="working-status__thought">
          <div className="working-status__thought-head">
            <Brain size={14} aria-hidden="true" />
            <span>{t("working.thinking")}</span>
            <span className="working-status__thought-meta">{t("working.live")}</span>
          </div>
          <div className="working-status__thought-body" ref={bodyRef}>
            {thoughtText}
          </div>
        </div>
      ) : null}
    </div>
  );
}
