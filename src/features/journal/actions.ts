"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { requireAdmin } from "@/lib/auth/session";
import { sealedTextSchema } from "@/lib/crypto/wrapped-key-schema";
import { todayInDhaka } from "@/lib/dates";
import { dayInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

// This file only ever sees ciphertext and a date.

const entryInput = sealedTextSchema(200_000).extend({ id: z.uuid(), version: z.int().min(1), entry_date: dayInput });

/** Autosave, like a note: no refresh while typing, and never over a newer version from another device. */
export async function saveJournalEntry(input: z.input<typeof entryInput>): Promise<ActionResult & { conflict?: boolean }> {
  await requireAdmin();
  const parsed = entryInput.safeParse(input);
  if (!parsed.success || parsed.data.entry_date > todayInDhaka()) return { error: SAVE_FAILED };
  const { id, version, entry_date, ...sealed } = parsed.data;
  const supabase = await createClient();
  if (version === 1) {
    const { error } = await supabase.from("journal_entries").insert({ id, version, entry_date, ...sealed });
    if (error?.code === "23505") return { conflict: true }; // this day was started on another device
    return error ? { error: SAVE_FAILED } : {};
  }
  const { data, error } = await supabase
    .from("journal_entries")
    .update({ version, ...sealed })
    .eq("id", id)
    .eq("version", version - 1)
    .select("id");
  if (error) return { error: SAVE_FAILED };
  return data.length === 0 ? { conflict: true } : {};
}

/** After the editor closes. The list, and the way back to this day, then have the newest text. */
export async function refreshJournal() {
  await requireAdmin();
  revalidatePath("/journal", "layout");
}

export async function deleteJournalEntry(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("journal_entries").delete().eq("id", z.uuid().parse(input.id));
  if (error) return { error: "মোছা যায়নি। আবার চেষ্টা করুন।" };
  await logActivity("journal_entry_deleted");
  revalidatePath("/journal", "layout");
  return {};
}
