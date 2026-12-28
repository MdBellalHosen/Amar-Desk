import "server-only";
import { cache } from "react";
import { getCategories } from "@/features/money/queries";
import { monthOf, monthStart } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { type Budget, budgetText, budgetTone } from "./types";

/** The most used up first. The database adds up what was spent. */
export const getBudgets = cache(async (month: string): Promise<Budget[]> => {
  const supabase = await createClient();
  const [status, categories] = await Promise.all([
    rows<Omit<Budget, "name">>(supabase.rpc("budget_status", { month_start: monthStart(month) })),
    getCategories(),
  ]);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return status
    .map((budget) => ({ ...budget, name: names.get(budget.category_id) ?? "" }))
    .sort((a, b) => b.spent_minor / b.limit_minor - a.spent_minor / a.limit_minor);
});

/** The last month before this one that had a budget, and for which categories. */
export async function getEarlierBudget(month: string): Promise<{ month: string; categoryIds: string[] } | null> {
  const supabase = await createClient();
  const earlier = await rows<{ month: string; category_id: string }>(
    supabase
      .from("budgets")
      .select("month,category_id")
      .lt("month", monthStart(month))
      .order("month", { ascending: false })
      .limit(1000),
  );
  if (earlier.length === 0) return null;
  const last = earlier[0].month;
  return { month: monthOf(last), categoryIds: earlier.filter((row) => row.month === last).map((row) => row.category_id) };
}

/** What to say after an expense is saved: nothing below 80%, or how the budget stands now (PRD M08). */
export async function budgetNotice(categoryId: string | null, date: string): Promise<string | undefined> {
  if (!categoryId) return;
  const budget = (await getBudgets(monthOf(date))).find((item) => item.category_id === categoryId);
  if (budget && budgetTone(budget) !== "ok") return `${budget.name}-এর budget: ${budgetText(budget)}`;
}
