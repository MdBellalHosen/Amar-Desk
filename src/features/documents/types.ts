import type { DocumentMeta } from "@/lib/crypto/records";
import type { MimeType } from "@/lib/files";

export const CATEGORIES = {
  nid: "NID",
  passport: "Passport",
  bank: "Bank",
  certificate: "সনদ",
  study: "পড়াশোনা",
  medical: "চিকিৎসা",
  receipt: "Receipt",
  photo: "ছবি",
  other: "অন্যান্য",
} as const;
export type DocumentCategory = keyof typeof CATEGORIES;

/** These start as Locked (PRD M04). */
export const LOCKED_FIRST: readonly DocumentCategory[] = ["nid", "passport", "bank", "certificate"];

export type DocumentRow = {
  id: string;
  mode: "normal" | "locked";
  category: DocumentCategory;
  folder: string | null;
  size: number;
  expires_on: string | null;
  title: string | null;
  mime_type: MimeType | null;
  tags: string[];
  file_iv: string | null;
  meta_ciphertext: string | null;
  meta_iv: string | null;
  version: number;
  deleted_at: string | null;
  created_at: string;
};

/** A row whose name is readable: a normal one, or a locked one while the vault is open. */
export type NamedDocument = { row: DocumentRow; meta: DocumentMeta | null };
