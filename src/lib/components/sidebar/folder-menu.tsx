"use client";

// Dependency-free anchored menus for the custom sidebar. The package's own
// row uses a Radix portal menu, but @radix-ui/* is only a transitive dependency
// here, so this is a small portal primitive with the same keyboard/outside
// behavior. Portaling to body keeps it visible outside the thread scroll area.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Folder, FolderOpen, Pencil, Trash2 } from "lucide-react";
import { useThreadList } from "@openuidev/react-ui";
import { useLocale } from "@/lib/locale-context";
import { cx } from "@/lib/components/style";
import { deleteFolder, forgetThreadMembership, moveThreadToFolder, useFolders } from "@/lib/folder-store";
import type { Folder as FolderType } from "@/lib/folders";

interface AnchoredMenuProps {
  label: string;
  anchorRect: DOMRect;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}

function AnchoredMenu({ label, anchorRect, triggerRef, onClose, children }: AnchoredMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  // Position after mount so the menu's own size is known; flip above the
  // trigger when there is not enough room below.
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    let top = anchorRect.bottom + 4;
    if (top + height > window.innerHeight - 8) top = Math.max(8, anchorRect.top - height - 4);
    const left = Math.max(8, Math.min(anchorRect.right - width, window.innerWidth - width - 8));
    setCoords({ top, left });
  }, [anchorRect, children]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        triggerRef.current?.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
        );
        if (items.length === 0) return;
        event.preventDefault();
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const next = (current + direction + items.length) % items.length;
        items[next]?.focus();
      }
    };
    // Capture scroll anywhere (including the thread list) so a stale menu
    // never floats away from its row. Scrolling inside the menu itself (a long
    // folder list) must not close it.
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose, triggerRef]);

  return createPortal(
    <div
      ref={menuRef}
      className="chat-folder-menu"
      role="menu"
      aria-label={label}
      style={{
        position: "fixed",
        top: coords?.top ?? anchorRect.bottom + 4,
        left: coords?.left ?? anchorRect.right - 200,
        visibility: coords ? "visible" : "hidden",
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode;
  danger?: boolean;
  trailing?: ReactNode;
  /** When true the parent menu stays open (e.g. switching to a sub-view). */
  keepOpen?: boolean;
  onSelect?: () => void;
  onClose?: () => void;
}

function MenuItem({
  icon,
  danger,
  trailing,
  keepOpen,
  onSelect,
  onClose,
  className,
  children,
  ...rest
}: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cx("chat-folder-menu__item", danger && "chat-folder-menu__item--danger", className)}
      onClick={() => {
        onSelect?.();
        if (!keepOpen) onClose?.();
      }}
      {...rest}
    >
      {icon !== undefined && (
        <span className="chat-folder-menu__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="chat-folder-menu__label">{children}</span>
      {trailing !== undefined && (
        <span className="chat-folder-menu__trailing" aria-hidden="true">
          {trailing}
        </span>
      )}
    </button>
  );
}

interface FolderMenuProps {
  folder: FolderType;
  anchorRect: DOMRect;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onRename: () => void;
}

export function FolderMenu({ folder, anchorRect, triggerRef, onClose, onRename }: FolderMenuProps) {
  const { t } = useLocale();
  return (
    <AnchoredMenu
      label={t("folders.folderActions", { name: folder.name })}
      anchorRect={anchorRect}
      triggerRef={triggerRef}
      onClose={onClose}
    >
      <MenuItem
        icon={<Pencil size="1em" />}
        onSelect={onRename}
        onClose={onClose}
      >
        {t("folders.renameFolder")}
      </MenuItem>
      <MenuItem
        danger
        icon={<Trash2 size="1em" />}
        title={t("folders.deleteFolderHint")}
        aria-label={t("folders.deleteFolder")}
        onSelect={() => deleteFolder(folder.id)}
        onClose={onClose}
      >
        {t("folders.deleteFolder")}
      </MenuItem>
    </AnchoredMenu>
  );
}

interface ThreadMenuProps {
  threadId: string;
  currentFolderId: string | null;
  anchorRect: DOMRect;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onRename: () => void;
}

export function ThreadMenu({
  threadId,
  currentFolderId,
  anchorRect,
  triggerRef,
  onClose,
  onRename,
}: ThreadMenuProps) {
  const { t } = useLocale();
  const folders = useFolders().folders;
  const deleteThread = useThreadList((s) => s.deleteThread);
  const [view, setView] = useState<"main" | "move">("main");

  return (
    <AnchoredMenu label={t("folders.threadActions")} anchorRect={anchorRect} triggerRef={triggerRef} onClose={onClose}>
      {view === "main" ? (
        <>
          <MenuItem icon={<Pencil size="1em" />} onSelect={onRename} onClose={onClose}>
            {t("folders.renameThread")}
          </MenuItem>
          <MenuItem
            icon={<FolderOpen size="1em" />}
            trailing={<ChevronRight size="1em" />}
            keepOpen
            onSelect={() => setView("move")}
          >
            {t("folders.moveToFolder")}
          </MenuItem>
          <div className="chat-folder-menu__separator" />
          <MenuItem
            danger
            icon={<Trash2 size="1em" />}
            onSelect={() => {
              deleteThread(threadId);
              forgetThreadMembership(threadId);
            }}
            onClose={onClose}
          >
            {t("folders.deleteThread")}
          </MenuItem>
        </>
      ) : (
        <>
          <div className="chat-folder-menu__move-head">
            <button
              type="button"
              role="menuitem"
              className="chat-folder-menu__item chat-folder-menu__back"
              aria-label={t("folders.moveBack")}
              onClick={() => setView("main")}
            >
              <span className="chat-folder-menu__icon" aria-hidden="true">
                <ChevronLeft size="1em" />
              </span>
              <span className="chat-folder-menu__title">{t("folders.moveTitle")}</span>
            </button>
          </div>
          {currentFolderId !== null && (
            <MenuItem
              icon={<FolderOpen size="1em" />}
              onSelect={() => moveThreadToFolder(threadId, null)}
              onClose={onClose}
            >
              {t("folders.moveToUnfiled")}
            </MenuItem>
          )}
          {folders.length === 0 && <p className="chat-folder-menu__hint">{t("folders.noFolders")}</p>}
          {folders.map((folder) => (
            <MenuItem
              key={folder.id}
              icon={<Folder size="1em" />}
              trailing={folder.id === currentFolderId ? <Check size="1em" /> : undefined}
              onSelect={() => moveThreadToFolder(threadId, folder.id, { expand: true })}
              onClose={onClose}
            >
              <span className="chat-folder-user-text">{folder.name}</span>
            </MenuItem>
          ))}
        </>
      )}
    </AnchoredMenu>
  );
}
