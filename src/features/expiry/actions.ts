"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { dayInput, noteInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const expiryInput = z.strictObject({
  id: z.uuid().optional(),
  title: z.string().trim().min(1, "কিসের মেয়াদ, নাম দিন।").max(100, "নাম ১০০ অক্ষরের মধ্যে লিখুন।"),
  kind: z.enum(["id", "licence", "domain", "warranty", "other"]),
  expires_on: dayInput,
  note: noteInput(),
});
export type ExpiryInput = z.input<typeof expiryInput>;

export async function saveExpiry(input: ExpiryInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = expiryInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...expiry } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("expiries").update(expiry).eq("id", id)
    : await supabase.from("expiries").insert(expiry);
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteExpiry(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("expiries").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
