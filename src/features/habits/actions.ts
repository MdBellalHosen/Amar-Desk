"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";
import { countInput, dayInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const habitInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Habit-এর নাম দিন।").max(60, "নাম ৬০ অক্ষরের মধ্যে লিখুন।"),
  frequency: z.enum(["daily", "weekly"]),
  times_per_week: countInput(1, 7, "সপ্তাহে ১ থেকে ৭ বার দেওয়া যায়।"),
});
export type HabitInput = z.input<typeof habitInput>;

export async function saveHabit(input: HabitInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = habitInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...habit } = parsed.data;
  const supabase = await createClient();
  const { error } = id ? await supabase.from("habits").update(habit).eq("id", id) : await supabase.from("habits").insert(habit);
  return error ? { error: SAVE_FAILED } : saved();
}

const tickInput = z.strictObject({ id: z.uuid(), date: dayInput, done: z.boolean() });

/** Says how the day should be, not "turn it around", so a double tap or a second device does no harm. */
export async function setHabitDone(input: z.input<typeof tickInput>): Promise<ActionResult> {
  await requireAdmin();
  const { id, date, done } = tickInput.parse(input);
  if (date > todayInDhaka()) return { error: "সামনের দিন এখনো আসেনি।" };
  const supabase = await createClient();
  const { error } = done
    ? await supabase.from("habit_logs").upsert({ habit_id: id, date }, { onConflict: "habit_id,date" })
    : await supabase.from("habit_logs").delete().eq("habit_id", id).eq("date", date);
  return error ? { error: SAVE_FAILED } : saved();
}

export async function archiveHabit(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("habits")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteHabit(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("habits").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
