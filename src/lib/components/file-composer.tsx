"use client";

import { useThread, useThreadList } from "@openuidev/react-headless";
import { IconButton, useLayoutContext } from "@openuidev/react-ui";
import { ArrowUp, AlertTriangle, FileText, Loader2, Paperclip, Square, X } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  ACCEPT_ATTR,
  MAX_FILES,
  MAX_IMAGES,
  composeUserMessageContent,
  formatBytes,
  isImageFile,
  type AttachmentFile,
} from "@/lib/attachments";
import {
  newPendingFileId,
  readAttachedFile,
  type PendingFile,
} from "@/lib/file-read";

// Mirrors the package's shouldSubmitOnEnter: while a CJK IME composition is
// open, Enter commits the candidate instead of sending the message.
const IME_KEY_CODE = 229;

const DEFAULT_PROMPT_WITH_FILES = "请阅读我上传的文件内容，并结合文件回答我的问题。";
const DEFAULT_PROMPT_WITH_IMAGES = "请查看我上传的图片，并结合图片内容回答我的问题。";
const DEFAULT_PROMPT_WITH_FILES_AND_IMAGES = "请阅读我上传的文件和图片，并结合它们回答我的问题。";

export function FileComposer() {
  const processMessage = useThread((s) => s.processMessage);
  const cancelMessage = useThread((s) => s.cancelMessage);
  const isRunning = useThread((s) => s.isRunning);
  const isLoadingMessages = useThread((s) => s.isLoadingMessages);
  const selectedThreadId = useThreadList((s) => s.selectedThreadId);
  const { layout } = useLayoutContext();

  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reading = files.some((file) => file.status === "reading");
  const readyFiles = files.filter((file) => file.status === "ready");
  const hasImage = readyFiles.some((file) => file.kind === "image");
  const hasDraft = text.trim().length > 0 || readyFiles.length > 0;
  const canSend = hasDraft && !reading && !isRunning && !isLoadingMessages;

  // Auto-grow the textarea exactly like the built-in composer.
  useLayoutEffect(() => {
    const input = textareaRef.current;
    if (!input) return;
    input.style.height = "0px";
    input.style.height = `${Math.max(input.scrollHeight, 32)}px`;
  }, [text]);

  // Focus a fresh thread's composer on desktop; re-runs when the thread changes.
  useLayoutEffect(() => {
    if (layout === "mobile" || isLoadingMessages) return;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [selectedThreadId, layout, isLoadingMessages]);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(""), 4000);
  };

  const openFilePicker = () => {
    if (isRunning || isLoadingMessages) return;
    fileInputRef.current?.click();
  };

  const handleFilesChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    // Reset so picking the same file again still fires change.
    event.target.value = "";
    if (picked.length === 0) return;

    const room = MAX_FILES - files.length;
    if (room <= 0) {
      showNotice(`最多添加 ${MAX_FILES} 个文件，请先移除部分文件。`);
      return;
    }
    if (picked.length > room) {
      showNotice(`最多添加 ${MAX_FILES} 个文件，超出的 ${picked.length - room} 个已忽略。`);
    }
    const chosen = picked.slice(0, room);

    // Images are bulky vision inputs, so they have their own smaller cap.
    let imageRoom = MAX_IMAGES - files.filter((file) => file.kind === "image").length;
    let droppedImages = 0;
    const accepted = chosen.filter((file) => {
      if (!isImageFile(file)) return true;
      if (imageRoom > 0) {
        imageRoom -= 1;
        return true;
      }
      droppedImages += 1;
      return false;
    });
    if (droppedImages > 0) {
      showNotice(`最多添加 ${MAX_IMAGES} 张图片，超出的 ${droppedImages} 张已忽略。`);
    }
    if (accepted.length === 0) return;

    const placeholders: PendingFile[] = accepted.map((file) => ({
      id: newPendingFileId(),
      name: file.name,
      size: file.size,
      status: "reading",
      // Known up front so a second pick while this batch is still reading counts it.
      kind: isImageFile(file) ? "image" : undefined,
    }));
    setFiles((previous) => [...previous, ...placeholders]);

    const results = await Promise.all(
      accepted.map((file, index) => readAttachedFile(file, placeholders[index]!.id)),
    );
    setFiles((previous) =>
      previous.map((file) => results.find((result) => result.id === file.id) ?? file),
    );
  };

  const removeFile = (id: string) => {
    setFiles((previous) => previous.filter((file) => file.id !== id));
  };

  const handleSubmit = () => {
    if (!canSend) return;

    const attachments: AttachmentFile[] = readyFiles.map((file) => ({
      id: file.id,
      name: file.name,
      size: file.size,
      kind: file.kind ?? "text",
      chars: file.chars ?? file.text?.length ?? 0,
      truncated: file.truncated ?? false,
      text: file.text ?? "",
      imageUrl: file.imageUrl,
      mimeType: file.mimeType,
    }));

    const hasImages = attachments.some((file) => file.kind === "image");
    const hasDocuments = attachments.some((file) => file.kind !== "image");
    const defaultPrompt = hasImages
      ? hasDocuments
        ? DEFAULT_PROMPT_WITH_FILES_AND_IMAGES
        : DEFAULT_PROMPT_WITH_IMAGES
      : DEFAULT_PROMPT_WITH_FILES;
    const userText = text.trim() ? text : attachments.length > 0 ? defaultPrompt : "";
    const content = attachments.length > 0 ? composeUserMessageContent(userText, attachments) : userText;

    void processMessage({ role: "user", content });
    setText("");
    setFiles([]);
    setNotice("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === IME_KEY_CODE) return;
    event.preventDefault();
    if (isRunning) {
      cancelMessage();
      return;
    }
    handleSubmit();
  };

  const submitDisabled = !isRunning && (reading || !hasDraft);

  return (
    <div className="openui-agent-thread-composer file-composer">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        accept={ACCEPT_ATTR}
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFilesChange}
      />

      {files.length > 0 ? (
        <div className="file-composer__chips" aria-live="polite">
          {files.map((file) => (
            <div key={file.id} className={`file-chip file-chip--${file.status}`}>
              <span className="file-chip__icon" aria-hidden="true">
                {file.status === "reading" ? (
                  <Loader2 size={14} className="file-composer__spin" />
                ) : file.status === "error" ? (
                  <AlertTriangle size={14} />
                ) : file.kind === "image" && file.imageUrl ? (
                  <img src={file.imageUrl} alt="" className="file-chip__thumb" />
                ) : (
                  <FileText size={14} />
                )}
              </span>
              <span className="file-chip__body">
                <span className="file-chip__name" title={file.name}>
                  {file.name}
                </span>
                <span className="file-chip__meta">
                  {file.status === "reading"
                    ? "正在读取文件…"
                    : file.status === "error"
                      ? (file.error ?? "读取失败")
                      : file.kind === "image"
                        ? `图片 · ${formatBytes(file.size)}`
                        : `${formatBytes(file.size)} · ${file.chars} 字符${file.truncated ? " · 已截断" : ""}`}
                </span>
              </span>
              <button
                type="button"
                className="file-chip__remove"
                aria-label={`移除文件 ${file.name}`}
                title="移除"
                onClick={() => removeFile(file.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {hasImage ? (
        <p className="file-composer__hint">
          图片会直接发给当前模型理解；若提示不支持图片，请到 Settings 切换支持视觉的模型（如 GPT-4o、Qwen-VL、Claude）。
        </p>
      ) : null}

      {notice ? (
        <p className="file-composer__notice" role="status">
          {notice}
        </p>
      ) : null}

      <div className="openui-agent-thread-composer__input-wrapper file-composer__wrapper">
        <IconButton
          type="button"
          variant="tertiary"
          size="small"
          className="file-composer__attach"
          icon={<Paperclip size="1.15em" strokeWidth={2} />}
          aria-label="添加文件"
          title="添加文件（文本、代码、Office、PDF、图片）"
          onClick={openFilePicker}
          disabled={isRunning || isLoadingMessages}
        />
        <textarea
          ref={textareaRef}
          value={text}
          rows={1}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          className="openui-agent-thread-composer__input file-composer__textarea"
          placeholder="输入消息，或点左侧回形针添加文件…"
          aria-label="消息输入框"
        />
        <div className="openui-agent-thread-composer__action-bar">
          <IconButton
            type="button"
            onClick={isRunning ? cancelMessage : handleSubmit}
            icon={isRunning ? <Square size="1em" fill="currentColor" /> : <ArrowUp size="1em" />}
            size="small"
            variant="primary"
            aria-label={isRunning ? "停止生成" : "发送消息"}
            disabled={submitDisabled}
            className="openui-agent-thread-composer__submit-button"
          />
        </div>
      </div>
    </div>
  );
}

export default FileComposer;
