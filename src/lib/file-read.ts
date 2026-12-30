// Browser-side reading of files picked in the chat composer.
// Text-like files are decoded locally; images are downscaled and re-encoded in
// the browser as JPEG; PDFs and Office documents are sent to /api/extract-file,
// which extracts their text on the server (no parser libraries in the client bundle).

import { withBase } from "./base-path";
import { t } from "./i18n";
import {
  MAX_FILE_BYTES,
  MAX_IMAGE_DATAURL_CHARS,
  MAX_TEXT_CHARS_PER_FILE,
  isImageFile,
  isOfficeFile,
  isPdfFile,
  isTextFile,
  type AttachmentKind,
} from "./attachments";

export type PendingFileStatus = "reading" | "ready" | "error";

export interface PendingFile {
  id: string;
  name: string;
  size: number;
  status: PendingFileStatus;
  /** Which reader produced the result; set when the read finishes. */
  kind?: AttachmentKind;
  /** Extracted text, present when status is "ready" and kind is not "image". */
  text?: string;
  chars?: number;
  truncated?: boolean;
  /** Compressed image data URL, present when status is "ready" and kind is "image". */
  imageUrl?: string;
  mimeType?: string;
  /** User-facing failure reason when status is "error". */
  error?: string;
}

let idSequence = 0;
export function newPendingFileId(): string {
  idSequence += 1;
  return `att_${Date.now().toString(36)}_${idSequence}`;
}

// Longest edge after downscaling. Detailed screenshots stay legible to vision
// models while keeping the base64 payload well under the request-body cap.
const MAX_IMAGE_EDGE = 1600;
const JPEG_QUALITIES = [0.86, 0.72, 0.58, 0.45];

function truncateText(text: string): { text: string; truncated: boolean } {
  // Strip a UTF-8 BOM that some Windows editors prepend.
  let cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  cleaned = cleaned.replace(/\r\n/g, "\n");
  if (cleaned.length <= MAX_TEXT_CHARS_PER_FILE) return { text: cleaned, truncated: false };
  return { text: cleaned.slice(0, MAX_TEXT_CHARS_PER_FILE), truncated: true };
}

/**
 * Decodes a text file. file.text() always uses UTF-8, which mojibakes GBK files
 * saved by Chinese Windows Notepad; decode strictly as UTF-8 first and fall back
 * to GBK (supported by every modern browser's TextDecoder).
 */
async function decodeTextFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("gbk").decode(bytes);
    } catch {
      return new TextDecoder("utf-8").decode(bytes);
    }
  }
}

async function extractWithServer(
  file: File,
  label: string,
): Promise<{ text: string; truncated: boolean }> {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch(withBase("/api/extract-file"), {
    method: "POST",
    body: form,
  });
  const data = (await response.json().catch(() => null)) as
    | { text?: unknown; truncated?: unknown; error?: { message?: string } }
    | null;
  if (!response.ok || typeof data?.text !== "string") {
    throw new Error(
      data?.error?.message || t("fileRead.parseFailed", { kind: label, status: response.status }),
    );
  }
  // The server caps its own output too; enforce the client budget regardless.
  return truncateText(data.text);
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Some browsers/formats reject createImageBitmap; fall back to <img>.
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(t("fileRead.decodeFailed")));
      element.src = objectUrl;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Downscales and re-encodes an image so its data URL fits the request-body
 * budget. Always JPEG (white background for transparency); animated GIFs keep
 * their first frame.
 */
async function compressImage(file: File): Promise<{ imageUrl: string; mimeType: string }> {
  const decoded = await decodeImage(file);
  try {
    if (!decoded.width || !decoded.height) throw new Error("无法读取图片尺寸");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器不支持图片处理");

    let scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(decoded.width, decoded.height));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
      for (const quality of JPEG_QUALITIES) {
        const imageUrl = canvas.toDataURL("image/jpeg", quality);
        if (imageUrl.length <= MAX_IMAGE_DATAURL_CHARS) {
          return { imageUrl, mimeType: "image/jpeg" };
        }
      }
      scale *= 0.7;
    }
    throw new Error(t("fileRead.imageTooLarge"));
  } finally {
    decoded.close();
  }
}

/** Reads one picked File into a composer chip state. Never rejects: failures become an error chip. */
export async function readAttachedFile(file: File, id: string): Promise<PendingFile> {
  const base = { id, name: file.name, size: file.size };

  if (file.size === 0) {
    return { ...base, status: "error", error: t("fileRead.empty") };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { ...base, status: "error", error: t("fileRead.tooLarge") };
  }

  try {
    if (isImageFile(file)) {
      const { imageUrl, mimeType } = await compressImage(file);
      return { ...base, status: "ready", kind: "image", imageUrl, mimeType, chars: 0 };
    }

    if (isPdfFile(file)) {
      const { text, truncated } = await extractWithServer(file, t("fileRead.kind.pdf"));
      if (!text.trim()) {
        return { ...base, status: "error", error: t("fileRead.pdfEmpty") };
      }
      return { ...base, status: "ready", kind: "pdf", text, chars: text.length, truncated };
    }

    if (isOfficeFile(file)) {
      const { text, truncated } = await extractWithServer(file, t("fileRead.kind.office"));
      if (!text.trim()) {
        return { ...base, status: "error", error: t("fileRead.officeEmpty") };
      }
      return { ...base, status: "ready", kind: "office", text, chars: text.length, truncated };
    }

    if (isTextFile(file)) {
      const raw = await decodeTextFile(file);
      const { text, truncated } = truncateText(raw);
      if (!text.trim()) {
        return { ...base, status: "error", error: t("fileRead.textEmpty") };
      }
      return { ...base, status: "ready", kind: "text", text, chars: text.length, truncated };
    }

    return {
      ...base,
      status: "error",
      error: t("fileRead.unsupported"),
    };
  } catch (err) {
    return {
      ...base,
      status: "error",
      error: err instanceof Error ? err.message : t("fileRead.failed"),
    };
  }
}
