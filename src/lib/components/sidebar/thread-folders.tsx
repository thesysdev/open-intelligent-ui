"use client";

// Custom sidebar content: user folders + Unfiled thread list.
//
// The package's ThreadList cannot group or render extra row actions and its
// ThreadButton is not exported, so rows copy the package's DOM/classes (and
// therefore its hover/selected/mobile styling) while adding folder menus,
// inline rename and native drag-and-drop. All folder state lives in
// @/lib/folder-store; threads/actions come from the headless store.

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  MessageCircle,
  X,
} from "lucide-react";
import {
  IconButton,
  Input,
  Skeleton,
  useLayoutContext,
  useNav,
  useThreadList,
  type Thread,
} from "@openuidev/react-ui";
import { useLocale } from "@/lib/locale-context";
import { cx } from "@/lib/components/style";
import { localChatStorage } from "@/lib/chat-storage";
import { partitionThreads, type Folder } from "@/lib/folders";
import {
  createFolder,
  moveThreadToFolder,
  pruneFolderMembership,
  renameFolder,
  toggleFolderCollapsed,
  useFolders,
} from "@/lib/folder-store";
import { FolderMenu, ThreadMenu } from "./folder-menu";

const THREAD_MIME = "text/openui-thread";

/** The internal sidebar store is not exported; the mobile overlay's click closes the drawer. */
function closeMobileSidebar() {
  if (typeof document === "undefined") return;
  document.querySelector<HTMLElement>(".openui-agent-sidebar-container__overlay")?.click();
}

interface InlineEditFieldProps {
  initialValue: string;
  placeholder: string;
  ariaLabel: string;
  submitLabel: string;
  cancelLabel: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

/** Compact rename/create field: Enter or the check commits, Escape/X cancels. */
function InlineEditField({
  initialValue,
  placeholder,
  ariaLabel,
  submitLabel,
  cancelLabel,
  onSubmit,
  onCancel,
}: InlineEditFieldProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    const trimmed = value.trim();
    if (trimmed) onSubmit(trimmed);
  };

  return (
    <form
      className="chat-folder-inline"
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <Input
        ref={inputRef}
        size="small"
        className="chat-folder-inline__input"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
      />
      <IconButton
        type="submit"
        size="2-extra-small"
        variant="tertiary"
        className="chat-folder-inline__confirm"
        icon={<Check size="1em" />}
        aria-label={submitLabel}
      />
      <IconButton
        type="button"
        size="2-extra-small"
        variant="tertiary"
        icon={<X size="1em" />}
        aria-label={cancelLabel}
        onClick={onCancel}
      />
    </form>
  );
}

function FolderSkeleton() {
  const { t } = useLocale();
  const widths = ["78%", "62%", "86%", "70%"];
  return (
    <div
      className="openui-agent-thread-list-skeleton"
      role="status"
      aria-live="polite"
      aria-label={t("folders.loading")}
    >
      <div className="openui-agent-thread-list-skeleton__group" aria-hidden="true">
        <Skeleton height="12px" width="48px" />
      </div>
      {widths.map((width) => (
        <div key={width} className="openui-agent-thread-list-skeleton__row" aria-hidden="true">
          <Skeleton height="14px" width={width} />
        </div>
      ))}
    </div>
  );
}

export function FolderThreadList() {
  const threads = useThreadList((s) => s.threads);
  const isLoadingThreads = useThreadList((s) => s.isLoadingThreads);
  const loadThreads = useThreadList((s) => s.loadThreads);
  const folderState = useFolders();
  const { t } = useLocale();

  const [requested, setRequested] = useState(false);
  const [creating, setCreating] = useState(false);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // The built-in ThreadList loads on mount; mirror it. Reconcile folder
  // membership against the persisted list once storage resolves — never against
  // the store's initial empty `threads`, which would wipe all assignments on
  // reload before listThreads finishes.
  useEffect(() => {
    let cancelled = false;
    setRequested(true);
    loadThreads();
    localChatStorage()
      .thread.listThreads()
      .then(({ threads: persisted }) => {
        if (!cancelled) pruneFolderMembership(persisted.map((thread) => thread.id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loadThreads]);

  const { groups, unfiled } = useMemo(
    () => partitionThreads(threads, folderState),
    [threads, folderState],
  );

  const handleDragOver = (event: DragEvent<HTMLElement>, key: string) => {
    if (
      !event.dataTransfer.types.includes(THREAD_MIME) &&
      !event.dataTransfer.types.includes("text/plain")
    ) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverKey((current) => (current === key ? current : key));
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    // Moving across a child fires dragleave with a relatedTarget still inside.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOverKey(null);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>, folderId: string | null) => {
    event.preventDefault();
    event.stopPropagation();
    const id =
      event.dataTransfer.getData(THREAD_MIME) || event.dataTransfer.getData("text/plain");
    setDragOverKey(null);
    if (id) moveThreadToFolder(id, folderId);
  };

  const showSkeleton = !requested || isLoadingThreads;

  return (
    <>
      <div className="chat-folder-toolbar">
        <span className="chat-folder-toolbar__title">{t("folders.title")}</span>
        <IconButton
          size="2-extra-small"
          variant="tertiary"
          icon={<FolderPlus size="1em" />}
          aria-label={t("folders.new")}
          title={t("folders.new")}
          aria-expanded={creating}
          onClick={() => setCreating((value) => !value)}
        />
      </div>

      {creating && (
        <InlineEditField
          initialValue=""
          placeholder={t("folders.newPlaceholder")}
          ariaLabel={t("folders.newPlaceholder")}
          submitLabel={t("folders.create")}
          cancelLabel={t("folders.cancel")}
          onSubmit={(name) => {
            createFolder(name);
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      )}

      <div className="openui-agent-thread-list chat-folder-scroll" aria-label={t("folders.title")}>
        {showSkeleton ? (
          <FolderSkeleton />
        ) : (
          <div className="openui-agent-thread-list-content chat-folder-content">
            {groups.map(({ folder, threads: folderThreads }) => (
              <FolderSection
                key={folder.id}
                folder={folder}
                threads={folderThreads}
                collapsed={folderState.collapsed[folder.id] === true}
                dragOver={dragOverKey === folder.id}
                onDragOver={(event) => handleDragOver(event, folder.id)}
                onDragLeave={handleDragLeave}
                onDrop={(event) => handleDrop(event, folder.id)}
              />
            ))}
            <UnfiledSection
              threads={unfiled}
              dragOver={dragOverKey === "unfiled"}
              onDragOver={(event) => handleDragOver(event, "unfiled")}
              onDragLeave={handleDragLeave}
              onDrop={(event) => handleDrop(event, null)}
            />
          </div>
        )}
      </div>
    </>
  );
}

interface FolderSectionProps {
  folder: Folder;
  threads: Thread[];
  collapsed: boolean;
  dragOver: boolean;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

function FolderSection({
  folder,
  threads,
  collapsed,
  dragOver,
  onDragOver,
  onDragLeave,
  onDrop,
}: FolderSectionProps) {
  const { t } = useLocale();
  const [renaming, setRenaming] = useState(false);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <section
      className={cx("chat-folder", dragOver && "chat-folder--drag-over")}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div
        className={cx(
          "chat-folder-header",
          menuRect !== null && "chat-folder-header--actions-open",
          renaming && "chat-folder-header--renaming",
        )}
      >
        {renaming ? (
          <InlineEditField
            initialValue={folder.name}
            placeholder={t("folders.newPlaceholder")}
            ariaLabel={t("folders.renameFolder")}
            submitLabel={t("folders.renameFolder")}
            cancelLabel={t("folders.cancel")}
            onSubmit={(name) => {
              renameFolder(folder.id, name);
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <>
            <button
              type="button"
              className="chat-folder-header__main"
              aria-expanded={!collapsed}
              aria-label={
                collapsed
                  ? t("folders.expand", { name: folder.name })
                  : t("folders.collapse", { name: folder.name })
              }
              title={t("folders.count", { count: threads.length })}
              onClick={() => toggleFolderCollapsed(folder.id)}
            >
              {collapsed ? (
                <ChevronRight className="chat-folder-header__chevron" size="1em" aria-hidden="true" />
              ) : (
                <ChevronDown className="chat-folder-header__chevron" size="1em" aria-hidden="true" />
              )}
              {collapsed ? (
                <FolderIcon className="chat-folder-header__folder-icon" size="1em" aria-hidden="true" />
              ) : (
                <FolderOpen className="chat-folder-header__folder-icon" size="1em" aria-hidden="true" />
              )}
              <span className="chat-folder-header__name chat-folder-user-text">{folder.name}</span>
              <span className="chat-folder-header__count" aria-hidden="true">
                {threads.length}
              </span>
            </button>
            <IconButton
              ref={triggerRef}
              className="chat-folder-header__menu-trigger"
              size="2-extra-small"
              variant="tertiary"
              icon={<Ellipsis size="1em" />}
              aria-label={t("folders.folderActions", { name: folder.name })}
              aria-haspopup="menu"
              aria-expanded={menuRect !== null}
              onClick={(event) => {
                // Read the rect before setState: the functional updater runs
                // after dispatch, when the event's currentTarget is null.
                const rect = event.currentTarget.getBoundingClientRect();
                setMenuRect((current) => (current ? null : rect));
              }}
            />
          </>
        )}
      </div>

      {!collapsed && !renaming && (
        <div className="chat-folder-children">
          {threads.length === 0 ? (
            <p className="chat-folder-empty">{t("folders.emptyHint")}</p>
          ) : (
            threads.map((thread) => <ThreadRow key={thread.id} thread={thread} folderId={folder.id} />)
          )}
        </div>
      )}

      {menuRect !== null && (
        <FolderMenu
          folder={folder}
          anchorRect={menuRect}
          triggerRef={triggerRef}
          onClose={() => setMenuRect(null)}
          onRename={() => {
            setMenuRect(null);
            setRenaming(true);
          }}
        />
      )}
    </section>
  );
}

interface UnfiledSectionProps {
  threads: Thread[];
  dragOver: boolean;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

function UnfiledSection({ threads, dragOver, onDragOver, onDragLeave, onDrop }: UnfiledSectionProps) {
  const { t } = useLocale();
  return (
    <section
      className={cx("chat-folder-unfiled", dragOver && "chat-folder-unfiled--drag-over")}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="openui-agent-thread-list-group chat-folder-unfiled__header">
        <FolderOpen className="chat-folder-unfiled__icon" size="1em" aria-hidden="true" />
        <span className="chat-folder-unfiled__title">{t("folders.unfiled")}</span>
        <span className="chat-folder-header__count" aria-hidden="true">
          {threads.length}
        </span>
      </div>
      {threads.map((thread) => (
        <ThreadRow key={thread.id} thread={thread} folderId={null} />
      ))}
    </section>
  );
}

interface ThreadRowProps {
  thread: Thread;
  folderId: string | null;
}

function ThreadRow({ thread, folderId }: ThreadRowProps) {
  const { t } = useLocale();
  const selectedThreadId = useThreadList((s) => s.selectedThreadId);
  const selectThread = useThreadList((s) => s.selectThread);
  const updateThread = useThreadList((s) => s.updateThread);
  const { layout } = useLayoutContext();
  const nav = useNav();

  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [renaming, setRenaming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = selectedThreadId === thread.id;

  return (
    <div
      className={cx(
        "openui-agent-thread-button",
        selected && "openui-agent-thread-button--selected",
        (menuRect !== null || renaming) && "openui-agent-thread-button--actions-open",
      )}
      draggable={!renaming}
      onDragStart={(event) => {
        event.dataTransfer.setData(THREAD_MIME, thread.id);
        // Firefox requires text/plain data for a drag to start.
        event.dataTransfer.setData("text/plain", thread.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      {renaming ? (
        <div className="chat-folder-rename-row">
          <MessageCircle className="openui-agent-thread-button-icon" size="1em" aria-hidden="true" />
          <InlineEditField
            initialValue={thread.title}
            placeholder={t("folders.renameThreadPlaceholder")}
            ariaLabel={t("folders.renameThread")}
            submitLabel={t("folders.renameThread")}
            cancelLabel={t("folders.cancel")}
            onSubmit={(title) => {
              if (title !== thread.title) updateThread({ ...thread, title });
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        </div>
      ) : (
        <button
          type="button"
          className="openui-agent-thread-button-title"
          onClick={() => {
            selectThread(thread.id);
            // Clear an active settings route so the thread view surfaces.
            if (nav.path !== undefined) nav.navigate(undefined);
            if (layout === "mobile") closeMobileSidebar();
          }}
        >
          <MessageCircle className="openui-agent-thread-button-icon" size="1em" aria-hidden="true" />
          <span className="openui-agent-thread-button-label">{thread.title}</span>
        </button>
      )}

      {!renaming && (
        <IconButton
          ref={triggerRef}
          className="openui-agent-thread-button-dropdown-trigger"
          icon={<Ellipsis size="1em" />}
          size="2-extra-small"
          variant="tertiary"
          aria-label={t("folders.threadActions")}
          aria-haspopup="menu"
          aria-expanded={menuRect !== null}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setMenuRect((current) => (current ? null : rect));
          }}
        />
      )}

      {menuRect !== null && (
        <ThreadMenu
          threadId={thread.id}
          currentFolderId={folderId}
          anchorRect={menuRect}
          triggerRef={triggerRef}
          onClose={() => setMenuRect(null)}
          onRename={() => {
            setMenuRect(null);
            setRenaming(true);
          }}
        />
      )}
    </div>
  );
}
