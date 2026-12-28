import { daysLeft } from "@/features/bills/types";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";

export type GoalKind = "money" | "count";

export type Goal = {
  id: string;
  title: string;
  kind: GoalKind;
  /** What is counted, for example "বই". Only for a count. */
  unit: string | null;
  target: number;
  current: number;
  due_on: string | null;
  note: string | null;
};

const DAYS_IN_MONTH = 30.4375;

export const goalAmount = ({ kind, unit }: Pick<Goal, "kind" | "unit">, value: number) =>
  kind === "money" ? formatTaka(value) : `${toBanglaDigits(value)}${unit ? ` ${unit}` : ""}`;

/** What is needed each month to be in time, rounded up. Null: done, no date, or the date has passed. */
export function neededPerMonth(goal: Goal, today: string): number | null {
  const left = goal.target - goal.current;
  if (left <= 0 || !goal.due_on || goal.due_on < today) return null;
  const months = Math.max(1, Math.round(daysLeft(goal.due_on, today) / DAYS_IN_MONTH));
  const step = goal.kind === "money" ? 100 : 1; // a whole taka, not paisa
  return Math.ceil(left / months / step) * step;
}

/** How it stands, in words. */
export function goalText(goal: Goal, today: string): string {
  const left = goal.target - goal.current;
  if (left <= 0) return "লক্ষ্য পূরণ হয়েছে";
  const rest = `আর ${goalAmount(goal, left)} বাকি`;
  if (!goal.due_on) return rest;
  if (goal.due_on < today) return `${rest}, তারিখ পার হয়ে গেছে`;
  const days = daysLeft(goal.due_on, today);
  if (days <= 31) return days === 0 ? `${rest}, আজ শেষ দিন` : `${rest}, হাতে ${toBanglaDigits(days)} দিন`;
  return `${rest}, মাসে ${goalAmount(goal, neededPerMonth(goal, today)!)} লাগবে (${friendlyDate(goal.due_on, today)} পর্যন্ত)`;
}
