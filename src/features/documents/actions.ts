"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { requireAdmin } from "@/lib/auth/session";
import { sealedTextSchema } from "@/lib/crypto/wrapped-key-schema";
import { isDate } from "@/lib/dates";
import { FILE_TYPES, MAX_FILE_BYTES, type MimeType } from "@/lib/files";
import { type ActionResult, rows, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { purgeLimits } from "./queries";
import { CATEGORIES, type DocumentCategory } from "./types";

const BUCKET = "documents";
const TAG_BYTES = 16; // what AES-GCM adds to a locked file

const shared = {
  category: z.enum(Object.keys(CATEGORIES) as [DocumentCategory]),
  folder: z
    .string()
    .trim()
    .max(60, "Folder-এর নাম ৬০ অক্ষরের মধ্যে লিখুন।")
    .transform((text) => text || null),
  expires_on: z
    .string()
    .transform((text) => text || null)
    .refine((text) => text === null || isDate(text), "তারিখ ঠিক করে দিন।"),
};
const title = z.string().trim().min(1, "Document-এর নাম দিন।").max(200);
const tags = z.array(z.string().min(1).max(40)).max(20);
const meta = sealedTextSchema(20_000);

const uploadInput = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("normal"),
    id: z.uuid(),
    size: z.int().min(1).max(MAX_FILE_BYTES),
    title,
    mime_type: z.enum(Object.keys(FILE_TYPES) as [MimeType]),
    tags,
    ...shared,
  }),
  // A locked document has no field for a title or a type, so neither can arrive in plain text.
  z.strictObject({
    mode: z.literal("locked"),
    id: z.uuid(),
    size: z.int().min(1).max(MAX_FILE_BYTES),
    file_iv: z.base64().length(16),
    meta,
    ...shared,
  }),
]);
export type UploadInput = z.input<typeof uploadInput>;

async function userId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) redirect("/login");
  return data.claims.sub;
}

/** Saves the details and returns an address that takes this one file. The file never passes Vercel. */
export async function startUpload(input: UploadInput): Promise<{ url: string; key: string } | { error: string }> {
  await requireAdmin();
  const parsed = uploadInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const path = `${await userId()}/${parsed.data.id}`;
  const row =
    parsed.data.mode === "locked"
      ? (({ meta, ...rest }) => ({ ...rest, meta_ciphertext: meta.ciphertext, meta_iv: meta.iv }))(parsed.data)
      : parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("documents").insert({ ...row, storage_path: path });
  if (error) return { error: SAVE_FAILED };

  const { data: upload, error: uploadError } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (uploadError) {
    await supabase.from("documents").delete().eq("id", parsed.data.id);
    return { error: "Upload শুরু করা গেল না। আবার চেষ্টা করুন।" };
  }
  return { url: upload.signedUrl, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! };
}

/** A new address for a file that has not arrived yet, such as one from a backup. */
export async function resumeUpload(input: { id: string }): Promise<{ url: string; key: string } | { error: string }> {
  await requireAdmin();
  const supabase = await createClient();
  const [row] = await rows<{ storage_path: string }>(
    supabase.from("documents").select("storage_path").eq("id", z.uuid().parse(input.id)).is("uploaded_at", null),
  );
  if (!row) return { error: SAVE_FAILED };
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUploadUrl(row.storage_path, { upsert: true });
  if (error) return { error: "Upload শুরু করা গেল না। আবার চেষ্টা করুন।" };
  return { url: data.signedUrl, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! };
}

/** The document shows up only after the whole file has really arrived. */
export async function finishUpload(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const id = z.uuid().parse(input.id);
  const supabase = await createClient();
  const [row] = await rows<{ storage_path: string; mode: string; size: number; restoring: boolean }>(
    supabase.from("documents").select("storage_path,mode,size,restoring").eq("id", id).is("uploaded_at", null),
  );
  if (!row) return { error: SAVE_FAILED };

  const { data: file, error } = await supabase.storage.from(BUCKET).info(row.storage_path);
  const expected = row.size + (row.mode === "locked" ? TAG_BYTES : 0);
  if (error || (file.size !== undefined && file.size !== expected)) {
    // The backup still has the file, so the document stays and waits for the next try.
    if (row.restoring) return { error: "কিছু file পৌঁছায়নি। আবার চাপুন, বাকিগুলো থেকে শুরু হবে।" };
    await removeDocuments([{ id, storage_path: row.storage_path }]);
    return { error: "File পুরোটা পৌঁছায়নি। আবার upload করুন।" };
  }
  const { error: saveError } = await supabase
    .from("documents")
    .update({ uploaded_at: new Date().toISOString(), restoring: false })
    .eq("id", id);
  if (saveError) return { error: SAVE_FAILED };
  revalidatePath("/documents", "layout");
  return {};
}

/** An address that works for 60 seconds (PRD M04). For a locked document it gives only ciphertext. */
export async function documentUrl(input: { id: string }): Promise<{ url: string } | { error: string }> {
  await requireAdmin();
  const supabase = await createClient();
  const [row] = await rows<{ storage_path: string }>(
    supabase.from("documents").select("storage_path").eq("id", z.uuid().parse(input.id)),
  );
  if (!row) return { error: "Document পাওয়া গেল না।" };
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(row.storage_path, 60);
  return error ? { error: "File খোলা গেল না। আবার চেষ্টা করুন।" } : { url: data.signedUrl };
}

const editInput = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("normal"), id: z.uuid(), version: z.int().min(2), title, tags, ...shared }),
  z.strictObject({ mode: z.literal("locked"), id: z.uuid(), version: z.int().min(2), meta, ...shared }),
]);
export type EditInput = z.input<typeof editInput>;

export async function updateDocument(input: EditInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = editInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, version, mode, category, folder, expires_on } = parsed.data;
  const details =
    parsed.data.mode === "locked"
      ? { meta_ciphertext: parsed.data.meta.ciphertext, meta_iv: parsed.data.meta.iv }
      : { title: parsed.data.title, tags: parsed.data.tags };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .update({ version, category, folder, expires_on, ...details })
    .eq("id", id)
    .eq("mode", mode)
    .eq("version", version - 1)
    .select("id");
  if (error) return { error: SAVE_FAILED };
  if (data.length === 0) return { error: "এটা অন্য device-এ বদলে গেছে। Page refresh করে আবার বদলান।" };
  revalidatePath("/documents", "layout");
  return {};
}

export async function trashDocument(input: { id: string; trashed: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("documents")
    .update({ deleted_at: input.trashed ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/documents", "layout");
  return {};
}

/** File first, details second. If it stops halfway, the details remain and it can be tried again. */
async function removeDocuments(documents: { id: string; storage_path: string }[]): Promise<ActionResult> {
  if (documents.length === 0) return {};
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).remove(documents.map((row) => row.storage_path));
  if (error) return { error: "মোছা যায়নি। আবার চেষ্টা করুন।" };
  const { error: rowError } = await supabase
    .from("documents")
    .delete()
    .in("id", documents.map((row) => row.id));
  return rowError ? { error: "মোছা যায়নি। আবার চেষ্টা করুন।" } : {};
}

/** Only from the Trash. A document in use cannot be destroyed in one step. */
export async function deleteForever(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const found = await rows<{ id: string; storage_path: string }>(
    supabase
      .from("documents")
      .select("id,storage_path")
      .eq("id", z.uuid().parse(input.id))
      .not("deleted_at", "is", null),
  );
  const result = await removeDocuments(found);
  if (!result.error) await logActivity("document_deleted");
  revalidatePath("/documents", "layout");
  return result;
}

/** Gives up on files that a restore could not bring back. Everything else stays. */
export async function discardWaiting(): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const result = await removeDocuments(
    await rows<{ id: string; storage_path: string }>(
      supabase.from("documents").select("id,storage_path").is("uploaded_at", null).eq("restoring", true),
    ),
  );
  revalidatePath("/backup");
  return result;
}

/** Empties what has been in the Trash for 30 days, and uploads that never finished. */
export async function purgeDocuments(): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { trash, unfinished } = purgeLimits();
  const columns = "id,storage_path";
  const found = await Promise.all([
    rows<{ id: string; storage_path: string }>(
      supabase.from("documents").select(columns).lt("deleted_at", trash).limit(100),
    ),
    rows<{ id: string; storage_path: string }>(
      supabase.from("documents").select(columns).is("uploaded_at", null).eq("restoring", false).lt("created_at", unfinished).limit(100),
    ),
  ]);
  const result = await removeDocuments(found.flat());
  revalidatePath("/documents", "layout");
  return result;
}
