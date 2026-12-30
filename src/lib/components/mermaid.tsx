"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { useLocale } from "@/lib/locale-context";
import { useColorScheme } from "./scheme";
import { cx } from "./style";

type MermaidModule = typeof import("mermaid");

let loader: Promise<MermaidModule> | undefined;
let sequence = 0;

/** Mermaid is large; load it on the first diagram (its diagram types split into their own chunks). */
function loadMermaid(): Promise<MermaidModule> {
  loader ??= import("mermaid");
  return loader;
}

type Result = { key: string; svg?: string; error?: string };

function stateKey(code: string, dark: boolean) {
  return `${dark ? "dark" : "light"}\n${code}`;
}

function MermaidDiagram({ code }: { code: string }) {
  const { t } = useLocale();
  const streaming = useIsStreaming();
  const host = useRef<HTMLDivElement>(null);
  const dark = useColorScheme(host) === "dark";
  const idRef = useRef("");
  if (!idRef.current) idRef.current = `oiu-mermaid-${++sequence}`;
  const [result, setResult] = useState<Result | null>(null);

  // The code is complete only once the answer has finished streaming: partial
  // Mermaid text would just flash parse errors while it arrives.
  const ready = !streaming && code.trim().length > 0;
  const key = stateKey(code, dark);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadMermaid()
      .then(({ default: mermaid }) =>
        mermaid.render(idRef.current, code, {
          config: {
            theme: dark ? "dark" : "default",
            securityLevel: "strict",
            fontFamily: "Inter, Arial, sans-serif",
          },
        }),
      )
      .then(({ svg }) => {
        if (!cancelled) setResult({ key, svg });
      })
      .catch((error: unknown) => {
        if (!cancelled) setResult({ key, error: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [ready, code, dark, key]);

  const current = result?.key === key ? result : null;
  const svg = current?.svg;
  const error = current?.error;

  if (!ready && !streaming) return null;

  return (
    <div ref={host} className={cx("iui-mermaid", !svg && !error && "is-loading")}>
      {svg ? (
        <div
          className="iui-mermaid-diagram"
          role="img"
          aria-label={t("mermaid.aria")}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : error ? (
        <div className="iui-mermaid-error" role="alert">
          <p className="iui-mermaid-error__title">{t("mermaid.error")}</p>
          <pre className="iui-mermaid-error__code">{code}</pre>
        </div>
      ) : (
        <div className="iui-mermaid-status" role="status" aria-live="polite">
          {t("mermaid.loading")}
        </div>
      )}
    </div>
  );
}

export const Mermaid = defineComponent({
  name: "Mermaid",
  props: z.object({ code: z.string() }),
  description:
    'A Mermaid diagram drawn from its text: flowchart, sequenceDiagram, classDiagram, stateDiagram-v2, erDiagram, gantt, pie, mindmap, timeline or journey. Pass the complete diagram source in code, starting with the diagram type, using \\n for line breaks, e.g. "flowchart LR\\n  A[Start] --> B{Ready?}\\n  B -->|yes| C[Done]".',
  component: ({ props }) => <MermaidDiagram code={typeof props.code === "string" ? props.code : ""} />,
});
