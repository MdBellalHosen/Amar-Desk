"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { STATUSES } from "@/lib/attendance";
import { requireAdmin } from "@/lib/auth/session";
import { isDate } from "@/lib/dates";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

function done(): ActionResult {
  revalidatePath("/", "layout");
  return {};
}

const placeInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Class বা জায়গার নাম দিন।").max(60),
  weekdays: z.array(z.int().min(0).max(6)).max(7),
  sessions_per_day: z.coerce.number().int().min(1).max(6),
  target_percent: z.coerce
    .number("Target ১ থেকে ১০০-র মধ্যে দিন।")
    .int("Target পূর্ণ সংখ্যায় দিন।")
    .min(1, "Target ১ থেকে ১০০-র মধ্যে দিন।")
    .max(100, "Target ১ থেকে ১০০-র মধ্যে দিন।"),
  count_late: z.boolean(),
});

export async function savePlace(input: z.input<typeof placeInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = placeInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...place } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("attendance_places").update(place).eq("id", id)
    : await supabase.from("attendance_places").insert(place);
  return error ? { error: SAVE_FAILED } : done();
}

export async function archivePlace(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("attendance_places")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : done();
}

const markInput = z.strictObject({
  place_id: z.uuid(),
  date: z.string().refine(isDate),
  session_no: z.int().min(1).max(6),
  status: z.enum(STATUSES).nullable(),
});

/** One entry per class: marking it again changes the entry. Null takes the mark away. */
export async function markAttendance(input: z.input<typeof markInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = markInput.safeParse(input);
  if (!parsed.success) return { error: SAVE_FAILED };
  const { status, ...slot } = parsed.data;
  const supabase = await createClient();
  const { error } = status
    ? await supabase
        .from("attendance_records")
        .upsert({ ...slot, status }, { onConflict: "place_id,date,session_no" })
    : await supabase
        .from("attendance_records")
        .delete()
        .eq("place_id", slot.place_id)
        .eq("date", slot.date)
        .eq("session_no", slot.session_no);
  return error ? { error: SAVE_FAILED } : done();
}
