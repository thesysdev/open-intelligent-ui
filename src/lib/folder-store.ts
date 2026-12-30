"use client";

// React bindings + localStorage persistence for folder state. The pure rules
// live in ./folders; this module mirrors the tiny external-store pattern in
// ./inspector-settings.ts (module listeners + useSyncExternalStore) so any
// component can read folders without prop drilling.

import { useSyncExternalStore } from "react";
import {
  EMPTY_FOLDER_STATE,
  FOLDERS_STORAGE_KEY,
  FOLDER_NAME_MAX,
  foldersReducer,
  normalizeFolderState,
  type FolderState,
} from "./folders";

let state: FolderState = EMPTY_FOLDER_STATE;
let loaded = false;
const listeners = new Set<() => void>();

function ensureLoaded(): FolderState {
  if (loaded) return state;
  loaded = true;
  if (typeof window === "undefined") return state;
  try {
    const raw = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    state = raw ? normalizeFolderState(JSON.parse(raw)) : EMPTY_FOLDER_STATE;
  } catch {
    state = EMPTY_FOLDER_STATE;
  }
  return state;
}

function persist(next: FolderState) {
  try {
    window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota or blocked storage: folders work for this page load only.
  }
}

function commit(next: FolderState) {
  if (next === state) return;
  state = next;
  if (typeof window !== "undefined") persist(state);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  ensureLoaded();
  listeners.add(listener);
  // Reflect changes made in another tab/window.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== FOLDERS_STORAGE_KEY) return;
    state = event.newValue ? normalizeFolderState(JSON.parse(event.newValue)) : EMPTY_FOLDER_STATE;
    listeners.forEach((l) => l());
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): FolderState {
  return ensureLoaded();
}

function getServerSnapshot(): FolderState {
  return EMPTY_FOLDER_STATE;
}

export function useFolders(): FolderState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Creates a folder and returns its id; null when the name is empty/invalid. */
export function createFolder(name: string): string | null {
  const trimmed = name.trim().slice(0, FOLDER_NAME_MAX);
  if (!trimmed || typeof crypto === "undefined" || !("randomUUID" in crypto)) return null;
  const folder = { id: crypto.randomUUID(), name: trimmed, createdAt: new Date().toISOString() };
  commit(foldersReducer(ensureLoaded(), { type: "folder/create", folder }));
  return folder.id;
}

export function renameFolder(id: string, name: string): void {
  commit(foldersReducer(ensureLoaded(), { type: "folder/rename", id, name }));
}

/** Deletes only the folder: its conversations return to Unfiled. */
export function deleteFolder(id: string): void {
  commit(foldersReducer(ensureLoaded(), { type: "folder/delete", id }));
}

export function toggleFolderCollapsed(id: string): void {
  commit(foldersReducer(ensureLoaded(), { type: "folder/toggleCollapsed", id }));
}

export function setFolderCollapsed(id: string, collapsed: boolean): void {
  commit(foldersReducer(ensureLoaded(), { type: "folder/setCollapsed", id, collapsed }));
}

export function moveThreadToFolder(
  threadId: string,
  folderId: string | null,
  opts: { expand?: boolean } = {},
): void {
  commit(
    foldersReducer(ensureLoaded(), {
      type: "thread/move",
      threadId,
      folderId,
      expand: opts.expand,
    }),
  );
}

/** Drops membership for one deleted thread immediately. */
export function forgetThreadMembership(threadId: string): void {
  commit(foldersReducer(ensureLoaded(), { type: "thread/forget", threadId }));
}

/** Drops membership for threads that no longer exist (deleted/evicted). */
export function pruneFolderMembership(existingIds: readonly string[]): void {
  commit(foldersReducer(ensureLoaded(), { type: "membership/prune", existingIds }));
}
