"use client";

import { useEffect } from "react";
import { useShowInspector } from "./inspector-settings";

const CDN_URL = "https://cdn.jsdelivr.net/npm/@openuidev/devtools@0/dist/devtools.browser.js";

type MountOptions = {
  React: unknown;
  ReactDOM: unknown;
  ReactDOMClient: unknown;
  loadReactLang: () => Promise<unknown>;
  props?: { enabled?: boolean; theme?: "light" | "dark"; [key: string]: unknown };
};

type DevtoolsModule = {
  mountOpenUIDevtools?: (options: MountOptions) => () => void;
};

// Load the CDN browser bundle without letting the bundler try to resolve it.
function loadCdnModule(url: string): Promise<unknown> {
  return (new Function("url", "return import(url)") as (value: string) => Promise<unknown>)(url);
}

/**
 * Hosts the OpenUI Inspector widget so its visibility comes from Settings and
 * its theme follows the page theme. The widget's browser build is loaded from
 * the CDN; it only mounts outside production builds.
 */
export function Inspector({ mode }: { mode: "light" | "dark" }) {
  const [show] = useShowInspector();
  const enabled = process.env.NODE_ENV !== "production" && show;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let unmount: (() => void) | undefined;
    let attach: (() => void) | undefined;

    void Promise.all([
      loadCdnModule(CDN_URL),
      import("react"),
      import("react-dom"),
      import("react-dom/client"),
    ])
      .then(([devtools, react, reactDom, reactDomClient]) => {
        if (cancelled) return;
        const mount = (devtools as DevtoolsModule).mountOpenUIDevtools;
        if (!mount) return;
        const doAttach = () => {
          if (cancelled) return;
          unmount = mount({
            React: react,
            ReactDOM: reactDom,
            ReactDOMClient: reactDomClient,
            loadReactLang: () => import("@openuidev/react-lang"),
            props: { enabled: true, theme: mode },
          });
        };
        if (document.body) doAttach();
        else {
          attach = doAttach;
          document.addEventListener("DOMContentLoaded", doAttach, { once: true });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (attach) document.removeEventListener("DOMContentLoaded", attach);
      const stop = unmount;
      unmount = undefined;
      if (!stop) return;
      // React 19 warns when another root is unmounted synchronously while this
      // tree is rendering/committing, so let the current commit finish first.
      window.setTimeout(() => stop(), 0);
    };
  }, [enabled, mode]);

  return null;
}

export default Inspector;
