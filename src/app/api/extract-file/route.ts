import { extractDocx, extractPptx, extractXlsx, type OfficeKind } from "@/lib/office-extract";
import { hasAllowedOrigin } from "@/lib/same-origin";
import { PDFParse } from "pdf-parse";

// Parsing runs in Node (pdfjs-dist and the Office libraries use Node APIs); never edge.
export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
// Mirror MAX_TEXT_CHARS_PER_FILE in src/lib/attachments.ts.
const MAX_TEXT_CHARS = 24_000;

// pdf-parse appends page markers such as "-- 1 of 14 --"; they add no content.
const PAGE_MARKER_RE = /^--\s*\d+\s*of\s*\d+\s*--\s*$/gm;

const OFFICE_MIME: Record<OfficeKind, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

type ExtractKind = "pdf" | OfficeKind;

function errorResponse(message: string, status: number) {
  return Response.json({ error: { message } }, { status });
}

/** Recognizes the file by extension (MIME types from browsers are unreliable on Windows). */
function kindOf(file: File): ExtractKind | null {
  const name = file.name.toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot === -1 ? "" : name.slice(dot + 1);
  if (file.type === "application/pdf" || ext === "pdf") return "pdf";
  for (const kind of Object.keys(OFFICE_MIME) as OfficeKind[]) {
    if (file.type === OFFICE_MIME[kind] || ext === kind) return kind;
  }
  return null;
}

async function extractPdf(bytes: Uint8Array): Promise<{ text: string; pages?: number }> {
  let parser: PDFParse | undefined;
  try {
    parser = new PDFParse({ data: bytes });
    const result = await parser.getText();
    const text = (result.text ?? "").replace(PAGE_MARKER_RE, "").replace(/[ \t]+\n/g, "\n").trim();
    return { text, pages: typeof result.total === "number" ? result.total : undefined };
  } finally {
    await parser?.destroy().catch(() => undefined);
  }
}

/** Extracts plain text from an uploaded PDF or Office document so the chat can include it in the message. */
export async function POST(req: Request) {
  if (!hasAllowedOrigin(req)) return errorResponse("Not allowed.", 403);
  if (!req.headers.get("content-type")?.includes("multipart/form-data")) {
    return errorResponse("expected multipart/form-data", 415);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("invalid form data", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) return errorResponse("missing file", 400);
  if (file.size === 0) return errorResponse("empty file", 400);
  if (file.size > MAX_FILE_BYTES) return errorResponse("file too large (10 MB max)", 413);

  const kind = kindOf(file);
  if (!kind) return errorResponse("only PDF, DOCX, XLSX and PPTX files are accepted by this endpoint", 415);

  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    let text: string;
    let pages: number | undefined;
    if (kind === "pdf") {
      ({ text, pages } = await extractPdf(bytes));
    } else if (kind === "docx") {
      text = (await extractDocx(bytes)).trim();
    } else if (kind === "xlsx") {
      text = extractXlsx(bytes).trim();
    } else {
      text = extractPptx(bytes).trim();
    }

    const truncated = text.length > MAX_TEXT_CHARS;
    if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
    return Response.json({
      text,
      chars: text.length,
      truncated,
      kind,
      pages,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown parse error";
    console.error(`[extract-file] ${kind} parsing failed:`, message);
    return errorResponse(`${kind.toUpperCase()} 解析失败：${message}`, 422);
  }
}
