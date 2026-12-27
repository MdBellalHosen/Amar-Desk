import type { Bytes } from "./crypto/bytes";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const STORAGE_BYTES = 1024 * 1024 * 1024; // Supabase Free, PRD section 2

export const FILE_TYPES = {
  "application/pdf": { name: "PDF", extension: "pdf" },
  "image/jpeg": { name: "JPG", extension: "jpg" },
  "image/png": { name: "PNG", extension: "png" },
  "image/heic": { name: "HEIC", extension: "heic" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { name: "DOCX", extension: "docx" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { name: "XLSX", extension: "xlsx" },
} as const;
export type MimeType = keyof typeof FILE_TYPES;
export const isMimeType = (text: string): text is MimeType => text in FILE_TYPES;
export const isImage = (type: string) => type.startsWith("image/");

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Looks at the first bytes, not only at the name. Null for any type the app does not take. */
export function detectType(start: Uint8Array, fileName: string): MimeType | null {
  const text = String.fromCharCode(...start.slice(0, 16));
  if (text.includes("%PDF-")) return "application/pdf";
  if (text.startsWith("\xFF\xD8\xFF")) return "image/jpeg";
  if (text.startsWith("\x89PNG\r\n\x1A\n")) return "image/png";
  if (/^[\s\S]{4}ftyp(hei[cxms]|hev[cxms]|mif1|msf1)/.test(text)) return "image/heic";
  if (text.startsWith("PK\x03\x04")) {
    if (/\.docx$/i.test(fileName)) return DOCX;
    if (/\.xlsx$/i.test(fileName)) return XLSX;
  }
  return null;
}

export const titleFromFileName = (name: string) => name.replace(/\.[a-z0-9]{1,5}$/i, "").trim().slice(0, 200);

/** Safe on every system: no slashes, no characters that Windows refuses. */
export const downloadName = (title: string, type: MimeType) =>
  `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() || "document"}.${FILE_TYPES[type].extension}`;

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

export const readBytes = async (file: Blob): Promise<Bytes> => new Uint8Array(await file.arrayBuffer());
