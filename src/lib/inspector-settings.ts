"use client";

import { useCallback, useSyncExternalStore } from "react";

// Whether the OpenUI Inspector widget is shown (development only). Kept in
// localStorage and shared through a tiny external store so Settings and the
// widget's host component stay in sync.

const STORAGE_KEY = "oiu:show-openui-inspector";

const listeners = new Set<() => void>();
let snapshot: boolean | null = null;

function getSnapshot(): boolean {
  if (snapshot !== null) return snapshot;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    // Hidden by default: only an explicit opt-in ("1") shows the Inspector.
    snapshot = raw === "1";
  } catch {
    snapshot = false;
  }
  return snapshot;
}

function getServerSnapshot(): boolean {
  return false;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setShowInspector(next: boolean) {
  snapshot = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Blocked storage: the choice applies to this page only.
  }
  listeners.forEach((listener) => listener());
}

export function useShowInspector(): [boolean, (next: boolean) => void] {
  const show = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const set = useCallback((next: boolean) => setShowInspector(next), []);
  return [show, set];
}
