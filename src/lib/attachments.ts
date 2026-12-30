// File-attachment support for the chat composer.
//
// Extracted file text is carried *inside* the user message content between
// sentinel lines. The chat API flattens text while forwarding every user
// message's images as vision inputs (see toInput in src/lib/chat-handler.ts),
// so attachments reach every model endpoint this app supports. Keeping the
// block in the stored message also means follow-up turns in the same thread
// still contain the file context. AttachmentUserMessage renders the block as
// compact file cards (and image thumbnails) instead of showing the raw
// extracted text in the chat bubble.

export type AttachmentKind = "text" | "pdf" | "office" | "image";

export interface AttachmentFile {
  id: string;
  name: string;
  size: number;
  /** Which reader produced this attachment. */
  kind: AttachmentKind;
  /** Extracted text. Empty for images. */
  text: string;
  /** Extracted characters. 0 for images. */
  chars: number;
  truncated: boolean;
  /** Images only: compressed data URL (`data:image/jpeg;base64,...`). */
  imageUrl?: string;
  /** Images only: MIME type of the compressed payload. */
  mimeType?: string;
}

export const MAX_FILES = 6;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
// Keeps a single large PDF/code file from filling the request body
// (the chat route caps request bodies at 1 MB; up to MAX_FILES are attached).
export const MAX_TEXT_CHARS_PER_FILE = 24_000;

// A deliberately unusual marker: it must never occur in ordinary user text.
export const ATTACHMENT_BLOCK_START = "[[[OPENUI_ATTACHED_FILES]]]";
export const ATTACHMENT_BLOCK_END = "[[[END_OPENUI_ATTACHED_FILES]]]";

const FILE_HEADER = (index: number, name: string) => `===== FILE ${index}: ${name} =====`;
const FILE_FOOTER = (index: number) => `===== END FILE ${index} =====`;

/** Extensions read directly in the browser with the local text decoder. */
export const TEXT_EXTENSIONS = new Set(
  [
    // prose / notes
    "txt", "md", "markdown", "mdx", "rst", "log", "text", "org", "adoc", "asciidoc", "tex", "bib", "rmd",
    // data / config / serialization
    "json", "jsonc", "json5", "jsonl", "ndjson", "ipynb", "csv", "tsv", "yaml", "yml", "toml",
    "ini", "cfg", "conf", "env", "properties", "plist", "xml", "svg", "webmanifest",
    // web / styles / templates
    "html", "htm", "xhtml", "css", "scss", "sass", "less", "vue", "svelte", "astro",
    // javascript / typescript
    "js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts",
    // python / jvm / c-family
    "py", "pyi", "java", "kt", "kts", "groovy", "gradle", "c", "h", "cc", "cpp", "cxx", "hpp", "hh",
    // other languages
    "go", "rs", "rb", "php", "swift", "m", "mm", "dart", "lua", "r", "scala", "sc", "clj", "cljs",
    "ex", "exs", "erl", "hs", "jl", "vim", "el", "lisp", "tcl", "sol", "prisma", "proto", "thrift", "nix",
    // shells / database / devops
    "sh", "bash", "zsh", "fish", "ps1", "bat", "cmd", "sql", "graphql", "gql", "tf", "hcl", "dockerfile",
    // build / lockfiles
    "make", "mk", "cmake", "lock", "sum", "mod",
    // subtitles / transcripts
    "srt", "vtt", "ass", "ssa",
  ].map((ext) => ext.toLowerCase()),
);

/** Extensionless (or dot-prefixed) text files commonly found in repositories. */
export const TEXT_FILE_NAMES = new Set(
  [
    "dockerfile", "containerfile", "makefile", "gnumakefile", "readme", "license", "licence",
    "changelog", "authors", "contributors", "gemfile", "rakefile", "procfile", "jenkinsfile",
    ".gitignore", ".gitattributes", ".env", ".npmrc", ".nvmrc", ".editorconfig", ".prettierrc",
    ".eslintrc", ".babelrc", ".dockerignore",
  ].map((name) => name.toLowerCase()),
);

/** Office documents whose text is extracted on the server (/api/extract-file). */
export const OFFICE_EXTENSIONS = new Set(["docx", "xlsx", "pptx"]);

/** Image formats the vision pipeline can send as multimodal parts. */
export const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"]);

export const MAX_IMAGES = 4;
// Compressed screenshots/photos stay well under the route's request-body cap.
export const MAX_IMAGE_DATAURL_CHARS = 1_600_000;

function extOf(fileName: string): string {
  const dot = fileName.toLowerCase().lastIndexOf(".");
  return dot === -1 ? "" : fileName.toLowerCase().slice(dot + 1);
}

export function isOfficeFile(file: File): boolean {
  return OFFICE_EXTENSIONS.has(extOf(file.name));
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_EXTENSIONS.has(extOf(file.name));
}

/**
 * The picker's accept list is derived from the same sets as validation, so the
 * dialog never hides a type the reader accepts (and vice versa). `text/*` and
 * `image/*` cover MIME-detected files whose extension is missing/unlisted.
 */
export const ACCEPT_ATTR = [
  ...[...TEXT_EXTENSIONS].map((ext) => `.${ext}`),
  // Dotfiles cannot be expressed by extension; list the common ones explicitly.
  ...[...TEXT_FILE_NAMES].filter((name) => name.startsWith(".")),
  ...[...OFFICE_EXTENSIONS].map((ext) => `.${ext}`),
  ...[...IMAGE_EXTENSIONS].map((ext) => `.${ext}`),
  ".pdf",
  "text/*",
  "image/*",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
].join(",");

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || extOf(file.name) === "pdf";
}

export function isTextFile(file: File): boolean {
  if (file.type.startsWith("text/")) return true;
  const lowerName = file.name.toLowerCase();
  if (TEXT_FILE_NAMES.has(lowerName)) return true;
  const ext = extOf(file.name);
  return ext !== "" && TEXT_EXTENSIONS.has(ext);
}

/** Builds the sentinel-delimited block appended to the outgoing user message. */
export function buildAttachmentBlock(files: AttachmentFile[]): string {
  const sections = files.map((file, index) => {
    const isImage = file.kind === "image";
    const meta = [
      `kind: ${file.kind}`,
      `file name: ${file.name}`,
      `size: ${formatBytes(file.size)}`,
      isImage ? `image type: ${file.mimeType ?? "image"}` : `extracted characters: ${file.chars}`,
      file.truncated ? "note: the extracted text was truncated because it is too long" : "",
    ]
      .filter(Boolean)
      .join("; ");
    const body = isImage ? "[image attached as a vision input; see the image part of this message]" : file.text;
    return [
      FILE_HEADER(index + 1, file.name),
      `(${meta})`,
      body,
      FILE_FOOTER(index + 1),
    ].join("\n");
  });

  return [
    ATTACHMENT_BLOCK_START,
    `The user attached ${files.length} file${files.length === 1 ? "" : "s"}. ` +
      "The extracted text of each document is included below as reference material, and any images are attached as image inputs. " +
      "Read them carefully and use them when answering.",
    "",
    sections.join("\n\n"),
    ATTACHMENT_BLOCK_END,
  ].join("\n");
}

/** Composes the stored/sent user content: the typed prompt plus the file block. */
export function composeMessageContent(userText: string, files: AttachmentFile[]): string {
  const prompt = userText.trim();
  if (files.length === 0) return prompt;
  const block = buildAttachmentBlock(files);
  return prompt ? `${prompt}\n\n${block}` : block;
}

/** Extracts the MIME type and base64 payload from a `data:` URL. */
export function dataUrlPayload(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;,]+);base64,([\s\S]*)$/.exec(dataUrl);
  return match ? { mimeType: match[1]!, data: match[2]! } : null;
}

/** AG-UI user content parts: plain text, or images sent as binary parts. */
export type UserContentPart =
  | { type: "text"; text: string }
  | { type: "binary"; mimeType: string; data: string; filename?: string };

/**
 * The content of an outgoing user message. Text-only messages stay a plain
 * string (every model endpoint accepts it); when images are attached the
 * content becomes a part array whose binary parts
 * openAIConversationMessageFormat serializes as `input_image`.
 */
export function composeUserMessageContent(
  userText: string,
  files: AttachmentFile[],
): string | UserContentPart[] {
  const text = composeMessageContent(userText, files);
  const images = files.flatMap((file): UserContentPart[] => {
    if (file.kind !== "image" || !file.imageUrl) return [];
    const payload = dataUrlPayload(file.imageUrl);
    if (!payload) return [];
    return [
      {
        type: "binary",
        mimeType: file.mimeType ?? payload.mimeType,
        data: payload.data,
        filename: file.name,
      },
    ];
  });
  return images.length === 0 ? text : [{ type: "text", text }, ...images];
}

export interface UserContentImage {
  mimeType: string;
  data?: string;
  url?: string;
  filename?: string;
}

/**
 * Reads the text and images out of a stored user message whose content is
 * either a string or an AG-UI part array (or an OpenAI-style input array).
 */
export function extractUserContent(content: unknown): { text: string; images: UserContentImage[] } {
  if (typeof content === "string") return { text: content, images: [] };
  if (!Array.isArray(content)) return { text: "", images: [] };
  const texts: string[] = [];
  const images: UserContentImage[] = [];
  for (const part of content) {
    if (!part || typeof part !== "object") continue;
    const p = part as Record<string, unknown>;
    if ((p.type === "text" || p.type === "input_text") && typeof p.text === "string") {
      texts.push(p.text);
    } else if (p.type === "binary") {
      const mimeType = typeof p.mimeType === "string" ? p.mimeType : undefined;
      if (!mimeType?.startsWith("image/")) continue;
      images.push({
        mimeType,
        data: typeof p.data === "string" ? p.data : undefined,
        url: typeof p.url === "string" ? p.url : undefined,
        filename: typeof p.filename === "string" ? p.filename : undefined,
      });
    } else if (p.type === "input_image") {
      const url = typeof p.image_url === "string" ? p.image_url : typeof p.url === "string" ? p.url : undefined;
      if (!url) continue;
      const payload = dataUrlPayload(url);
      images.push(
        payload
          ? { mimeType: payload.mimeType, data: payload.data }
          : { mimeType: "image/*", url },
      );
    }
  }
  return { text: texts.join("\n"), images };
}

/** A data URL or URL suitable for an <img src>. */
export function imageSource(image: UserContentImage): string {
  if (image.url) return image.url;
  return `data:${image.mimeType};base64,${image.data ?? ""}`;
}

export interface ParsedAttachmentMeta {
  name: string;
  kind: AttachmentKind;
}

export interface ParsedAttachmentMessage {
  /** The user's typed text with the attachment block removed. */
  text: string;
  files: ParsedAttachmentMeta[];
}

/**
 * Splits a stored user message into visible prompt text and attachment metadata.
 * Returns null for ordinary messages without a well-formed block.
 */
export function splitAttachmentMessage(raw: string): ParsedAttachmentMessage | null {
  const start = raw.indexOf(ATTACHMENT_BLOCK_START);
  if (start === -1) return null;
  const endMarker = raw.indexOf(ATTACHMENT_BLOCK_END, start);
  if (endMarker === -1) return null;

  const block = raw.slice(start, endMarker);
  const headers: { name: string; bodyStart: number }[] = [];
  const headerRe = /^===== FILE \d+: (.+?) =====\r?$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRe.exec(block)) !== null) {
    headers.push({ name: match[1]!.trim(), bodyStart: headerRe.lastIndex });
  }
  if (headers.length === 0) return null;

  // Messages saved before images existed have no "kind:" in their meta line.
  const files: ParsedAttachmentMeta[] = headers.map((header, index) => {
    const section = block.slice(header.bodyStart, headers[index + 1]?.bodyStart ?? block.length);
    const kindMatch = /^\(kind: (text|pdf|office|image)\b/m.exec(section);
    return { name: header.name, kind: (kindMatch?.[1] as AttachmentKind | undefined) ?? "text" };
  });

  const text = raw.slice(0, start).trimEnd();
  return { text, files };
}
