import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { env } from "./env";

const TEXT_TYPES = [
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json",
  "text/html",
  "application/xml",
];

export type Extracted = { text: string; note?: string };

/**
 * Text extraction for uploaded files. Formats that need a parser we do not
 * ship report that honestly instead of returning an empty document.
 */
export async function extractText(
  name: string,
  mime: string,
  buffer: Buffer,
): Promise<Extracted> {
  const ext = path.extname(name).toLowerCase();

  if (TEXT_TYPES.includes(mime) || [".txt", ".csv", ".md", ".json", ".html", ".xml"].includes(ext)) {
    return { text: buffer.toString("utf8").slice(0, 200_000) };
  }

  if (ext === ".pdf") {
    try {
      const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { text } = await extractPdf(pdf, { mergePages: true });
      return { text: String(text).slice(0, 200_000) };
    } catch (err) {
      return {
        text: "",
        note: `PDF text extraction failed: ${err instanceof Error ? err.message : "unknown error"}`,
      };
    }
  }

  if (ext === ".xlsx" || ext === ".xls") {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(buffer, { type: "buffer" });
      const parts = wb.SheetNames.map((sheet) => {
        const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheet]);
        return `# Sheet: ${sheet}\n${csv}`;
      });
      return { text: parts.join("\n\n").slice(0, 200_000) };
    } catch (err) {
      return {
        text: "",
        note: `Spreadsheet extraction failed: ${err instanceof Error ? err.message : "unknown error"}`,
      };
    }
  }

  if (ext === ".docx") {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value.slice(0, 200_000) };
    } catch (err) {
      return {
        text: "",
        note: `DOCX extraction failed: ${err instanceof Error ? err.message : "unknown error"}`,
      };
    }
  }

  if (mime.startsWith("image/")) {
    return { text: "", note: "Image stored. OCR is not configured, so no text was extracted." };
  }

  return { text: "", note: `No extractor is configured for ${mime || ext || "this file type"}.` };
}

export async function saveUpload(fileName: string, buffer: Buffer) {
  const dir = env.uploadDir;
  await mkdir(dir, { recursive: true });
  const safe = fileName.replace(/[^\w.\-() ]+/g, "_").slice(-120);
  const key = `${randomUUID()}-${safe}`;
  await writeFile(path.join(dir, key), buffer);
  return key;
}

export async function readUpload(key: string) {
  const resolved = path.join(env.uploadDir, path.basename(key));
  return readFile(resolved);
}
