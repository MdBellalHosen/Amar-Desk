"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthStart } from "@/lib/dates";
import { amountInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const monthInput = z.string().refine(isMonth).transform(monthStart);
const budgetInput = z.strictObject({ category_id: z.uuid(), month: monthInput, limit: amountInput });

export async function saveBudget(input: z.input<typeof budgetInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = budgetInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { limit, ...key } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("budgets")
    .upsert({ ...key, limit_minor: limit }, { onConflict: "category_id,month" });
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteBudget(input: { category_id: string; month: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("budgets")
    .delete()
    .eq("category_id", z.uuid().parse(input.category_id))
    .eq("month", monthInput.parse(input.month));
  return error ? { error: SAVE_FAILED } : saved();
}

export async function copyBudgets(input: { month: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("copy_budgets", { to_month: monthInput.parse(input.month) });
  return error ? { error: SAVE_FAILED } : saved();
}
