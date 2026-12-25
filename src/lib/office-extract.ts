// Server-side text extraction for Office documents, used by /api/extract-file.
// DOCX goes through mammoth; XLSX through SheetJS; PPTX is unzipped with
// fflate and its slide XML runs are read directly (no Office runtime needed).

import { strFromU8, unzipSync } from "fflate";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

export type OfficeKind = "docx" | "xlsx" | "pptx";

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, entity: string) => {
    if (entity.startsWith("#")) {
      const code = entity.startsWith("#x") || entity.startsWith("#X")
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return XML_ENTITIES[entity] ?? whole;
  });
}

/** Text of one slide XML: one line per paragraph, runs within a paragraph joined. */
export function slideXmlToText(xml: string): string {
  const lines: string[] = [];
  for (const paragraph of xml.split("</a:p>")) {
    const runs: string[] = [];
    const runRe = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g;
    let match: RegExpExecArray | null;
    while ((match = runRe.exec(paragraph)) !== null) runs.push(decodeXml(match[1]!));
    const line = runs.join("").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

export async function extractDocx(bytes: Uint8Array): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value;
}

export function extractXlsx(bytes: Uint8Array): string {
  const workbook = XLSX.read(bytes, { type: "array" });
  const parts: string[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
    if (!csv) continue;
    parts.push(workbook.SheetNames.length > 1 ? `## Sheet: ${name}\n${csv}` : csv);
  }
  return parts.join("\n\n");
}

export function extractPptx(bytes: Uint8Array): string {
  const entries = unzipSync(bytes);
  const slides: { number: number; path: string }[] = [];
  for (const path of Object.keys(entries)) {
    const match = /^ppt\/slides\/slide(\d+)\.xml$/.exec(path);
    if (match) slides.push({ number: Number(match[1]), path });
  }
  slides.sort((a, b) => a.number - b.number);
  const parts: string[] = [];
  for (const slide of slides) {
    const text = slideXmlToText(strFromU8(entries[slide.path]!));
    if (text) parts.push(`## Slide ${slide.number}\n${text}`);
  }
  return parts.join("\n\n");
}
