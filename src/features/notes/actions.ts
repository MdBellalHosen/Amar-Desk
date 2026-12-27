"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const noteInput = z.strictObject({
  id: z.uuid(),
  version: z.int().min(1),
  title: z.string().max(200),
  body: z.string().max(100_000, "Note অনেক বড় হয়ে গেছে। ভাগ করে নিন।"),
  tags: z.array(z.string().min(1).max(40)).max(20),
});

/**
 * Autosave. It does not refresh the page: that would interrupt the typing.
 * "conflict" means another device saved a newer version, and nothing was overwritten.
 */
export async function saveNote(input: z.input<typeof noteInput>): Promise<ActionResult & { conflict?: boolean }> {
  await requireAdmin();
  const parsed = noteInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, version, ...note } = parsed.data;
  const supabase = await createClient();
  if (version === 1) {
    const { error } = await supabase.from("notes").insert({ id, version, ...note });
    return error ? { error: SAVE_FAILED } : {};
  }
  const { data, error } = await supabase
    .from("notes")
    .update({ version, ...note })
    .eq("id", id)
    .eq("version", version - 1)
    .select("id");
  if (error) return { error: SAVE_FAILED };
  return data.length === 0 ? { conflict: true } : {};
}

/** After the editor closes. The list, and the way back to this note, then show the newest text. */
export async function refreshNotes() {
  await requireAdmin();
  revalidatePath("/notes", "layout");
}

export async function pinNote(input: { id: string; pinned: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("notes")
    .update({ pinned_at: input.pinned ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : {};
}

export async function deleteNote(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("notes").delete().eq("id", z.uuid().parse(input.id));
  if (error) return { error: "মোছা যায়নি। আবার চেষ্টা করুন।" };
  revalidatePath("/notes");
  return {};
}
