import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";

export type Budget = { category_id: string; name: string; limit_minor: number; spent_minor: number };

/** 80% is a warning, 100% means the money is used up (PRD M08). */
export const WARN_AT = 80;

/** Rounded down: 79.9% has not reached 80% yet. */
export const percentUsed = ({ spent_minor, limit_minor }: Pick<Budget, "spent_minor" | "limit_minor">) =>
  Math.floor((spent_minor * 100) / limit_minor);

export function budgetTone(budget: Pick<Budget, "spent_minor" | "limit_minor">): "ok" | "near" | "over" {
  const percent = percentUsed(budget);
  return percent >= 100 ? "over" : percent >= WARN_AT ? "near" : "ok";
}

/** "৮৫% শেষ, বাকি ৳750". The same words on the page, in the warning and for a screen reader. */
export function budgetText(budget: Pick<Budget, "spent_minor" | "limit_minor">): string {
  const left = budget.limit_minor - budget.spent_minor;
  if (left < 0) return `${formatTaka(-left)} বেশি খরচ হয়ে গেছে`;
  if (left === 0) return "পুরোটা শেষ";
  return `${toBanglaDigits(percentUsed(budget))}% শেষ, বাকি ${formatTaka(left)}`;
}
