// Conversation folders: pure state model, validation, reducer and grouping.
//
// The React/localStorage wrapper lives in ./folder-store; keeping every branch
// here free of React and DOM lets the vitest node environment test it directly.
// Folders are an app-only layer over the package's threads: a thread's folder
// assignment is stored separately (membership maps threadId -> folderId), so
// the thread records in oiu:v2:threads and the patched chat store need no
// changes. Deleting a folder only drops its membership; the conversations
// themselves stay in Unfiled.

export const FOLDERS_STORAGE_KEY = "oiu:v2:folders";
export const FOLDER_NAME_MAX = 60;

export interface Folder {
  id: string;
  name: string;
  createdAt: string;
}

export interface FolderState {
  /** Display/storage order; new folders are prepended. */
  folders: Folder[];
  /** threadId -> folderId */
  membership: Record<string, string>;
  /** folderId -> true while collapsed; absent means expanded. */
  collapsed: Record<string, boolean>;
}

/** Stable reference used as the server snapshot and the empty initial state. */
export const EMPTY_FOLDER_STATE: FolderState = { folders: [], membership: {}, collapsed: {} };

export type FolderAction =
  | { type: "folder/create"; folder: Folder }
  | { type: "folder/rename"; id: string; name: string }
  | { type: "folder/delete"; id: string }
  | { type: "folder/toggleCollapsed"; id: string }
  | { type: "folder/setCollapsed"; id: string; collapsed: boolean }
  | { type: "thread/move"; threadId: string; folderId: string | null; expand?: boolean }
  | { type: "thread/forget"; threadId: string }
  | { type: "membership/prune"; existingIds: readonly string[] | ReadonlySet<string> }
  | { type: "state/replace"; state: FolderState };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Defensive parse of the persisted JSON. Never throws: corrupted or partial
 * data degrades to the empty state rather than breaking the sidebar.
 */
export function normalizeFolderState(raw: unknown): FolderState {
  if (!isPlainObject(raw)) return EMPTY_FOLDER_STATE;

  const folders: Folder[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.folders)) {
    for (const item of raw.folders) {
      if (!isPlainObject(item)) continue;
      const id = typeof item.id === "string" ? item.id : "";
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      folders.push({
        id,
        name: name.slice(0, FOLDER_NAME_MAX),
        createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
      });
    }
  }

  const membership: Record<string, string> = {};
  if (isPlainObject(raw.membership)) {
    for (const [threadId, folderId] of Object.entries(raw.membership)) {
      if (typeof folderId === "string" && seen.has(folderId)) membership[threadId] = folderId;
    }
  }

  const collapsed: Record<string, boolean> = {};
  if (isPlainObject(raw.collapsed)) {
    for (const [folderId, value] of Object.entries(raw.collapsed)) {
      if (seen.has(folderId) && value === true) collapsed[folderId] = true;
    }
  }

  return { folders, membership, collapsed };
}

/** Immutable reducer. No-op actions return the same reference so subscribers do not re-render. */
export function foldersReducer(state: FolderState, action: FolderAction): FolderState {
  switch (action.type) {
    case "folder/create":
      return { ...state, folders: [action.folder, ...state.folders] };

    case "folder/rename": {
      const name = action.name.trim().slice(0, FOLDER_NAME_MAX);
      const target = state.folders.find((f) => f.id === action.id);
      if (!name || !target || target.name === name) return state;
      return {
        ...state,
        folders: state.folders.map((f) => (f.id === action.id ? { ...f, name } : f)),
      };
    }

    case "folder/delete": {
      if (!state.folders.some((f) => f.id === action.id)) return state;
      const membership: Record<string, string> = {};
      for (const [threadId, folderId] of Object.entries(state.membership)) {
        if (folderId !== action.id) membership[threadId] = folderId;
      }
      const collapsed = { ...state.collapsed };
      delete collapsed[action.id];
      return {
        folders: state.folders.filter((f) => f.id !== action.id),
        membership,
        collapsed,
      };
    }

    case "folder/toggleCollapsed": {
      if (!state.folders.some((f) => f.id === action.id)) return state;
      return {
        ...state,
        collapsed: { ...state.collapsed, [action.id]: !state.collapsed[action.id] },
      };
    }

    case "folder/setCollapsed": {
      if (!state.folders.some((f) => f.id === action.id)) return state;
      const collapsed = { ...state.collapsed };
      if (action.collapsed) collapsed[action.id] = true;
      else delete collapsed[action.id];
      return { ...state, collapsed };
    }

    case "thread/move": {
      const { threadId, folderId } = action;
      if (folderId === null) {
        if (!(threadId in state.membership)) return state;
        const membership = { ...state.membership };
        delete membership[threadId];
        return { ...state, membership };
      }
      if (!state.folders.some((f) => f.id === folderId)) return state;
      if (state.membership[threadId] === folderId && !action.expand) return state;
      const next: FolderState = {
        ...state,
        membership: { ...state.membership, [threadId]: folderId },
      };
      if (action.expand && state.collapsed[folderId]) {
        next.collapsed = { ...state.collapsed };
        delete next.collapsed[folderId];
      }
      return next;
    }

    case "thread/forget": {
      if (!(action.threadId in state.membership)) return state;
      const membership = { ...state.membership };
      delete membership[action.threadId];
      return { ...state, membership };
    }

    case "membership/prune": {
      const live = action.existingIds instanceof Set ? action.existingIds : new Set(action.existingIds);
      let changed = false;
      const membership: Record<string, string> = {};
      for (const [threadId, folderId] of Object.entries(state.membership)) {
        if (live.has(threadId)) membership[threadId] = folderId;
        else changed = true;
      }
      return changed ? { ...state, membership } : state;
    }

    case "state/replace":
      return action.state;

    default:
      return state;
  }
}

export interface FolderGroup<T extends { id: string }> {
  folder: Folder;
  threads: T[];
}

/**
 * Splits threads into folder groups (in folder order, including empty folders)
 * and Unfiled. Input array order is preserved inside every group; threads whose
 * membership points at a missing folder are treated as Unfiled.
 */
export function partitionThreads<T extends { id: string }>(
  threads: readonly T[],
  state: FolderState,
): { groups: FolderGroup<T>[]; unfiled: T[] } {
  const byFolder = new Map<string, T[]>();
  for (const folder of state.folders) byFolder.set(folder.id, []);
  const unfiled: T[] = [];

  for (const thread of threads) {
    const folderId = state.membership[thread.id];
    const bucket = folderId !== undefined ? byFolder.get(folderId) : undefined;
    if (bucket) bucket.push(thread);
    else unfiled.push(thread);
  }

  const groups: FolderGroup<T>[] = state.folders.map((folder) => ({
    folder,
    threads: byFolder.get(folder.id) ?? [],
  }));
  return { groups, unfiled };
}
