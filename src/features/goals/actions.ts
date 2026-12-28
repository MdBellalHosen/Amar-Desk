"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { amountInput, countInput, noteInput, optionalDayInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Goal } from "./types";

const LARGEST = 999_999_999;
const shared = {
  id: z.uuid().optional(),
  title: z.string().trim().min(1, "লক্ষ্যটা কী, লিখুন।").max(100, "নাম ১০০ অক্ষরের মধ্যে লিখুন।"),
  due_on: optionalDayInput,
  note: noteInput(),
};
/** An empty "so far" means nothing yet. */
const orZero = <T extends z.ZodType<number, string>>(input: T) =>
  z.string().transform((text) => text.trim() || "0").pipe(z.union([z.literal("0").transform(() => 0), input]));

const goalInput = z.discriminatedUnion("kind", [
  z.strictObject({ ...shared, kind: z.literal("money"), unit: z.literal(""), target: amountInput, current: orZero(amountInput) }),
  z.strictObject({
    ...shared,
    kind: z.literal("count"),
    unit: z.string().trim().max(20, "একক ২০ অক্ষরের মধ্যে লিখুন, যেমন বই।"),
    target: countInput(1, LARGEST, "লক্ষ্যটা পূর্ণ সংখ্যায় লিখুন, যেমন 12।"),
    current: orZero(countInput(0, LARGEST, "এখন পর্যন্ত কত হয়েছে, পূর্ণ সংখ্যায় লিখুন।")),
  }),
]);
export type GoalInput = z.input<typeof goalInput>;

export async function saveGoal(input: GoalInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = goalInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, unit, ...rest } = parsed.data;
  const goal: Omit<Goal, "id"> = { ...rest, unit: unit || null };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("goals").update(goal).eq("id", id) : await supabase.from("goals").insert(goal);
  return error ? { error: SAVE_FAILED } : saved();
}

const addInput = z.discriminatedUnion("kind", [
  z.strictObject({ id: z.uuid(), kind: z.literal("money"), amount: amountInput }),
  z.strictObject({ id: z.uuid(), kind: z.literal("count"), amount: countInput(1, LARGEST, "কত যোগ হলো, পূর্ণ সংখ্যায় লিখুন।") }),
]);

export async function addToGoal(input: z.input<typeof addInput>): Promise<ActionResult> {
  return change(input, 1);
}

/** Undo. */
export async function takeFromGoal(input: z.input<typeof addInput>): Promise<ActionResult> {
  return change(input, -1);
}

async function change(input: z.input<typeof addInput>, sign: 1 | -1): Promise<ActionResult> {
  await requireAdmin();
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_to_goal", { goal: parsed.data.id, amount: sign * parsed.data.amount });
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteGoal(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("goals").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
