import { addDays, addMonths, isDate, monthOf, monthStart } from "@/lib/dates";

export const PERIODS = [
  { value: "7", label: "৭ দিন" },
  { value: "30", label: "৩০ দিন" },
  { value: "month", label: "এ মাস" },
  { value: "year", label: "এ বছর" },
  { value: "custom", label: "নিজে বাছুন" },
] as const;
export type PeriodName = (typeof PERIODS)[number]["value"];
export type Period = { name: PeriodName; from: string; to: string };

const LONGEST_DAYS = 3650;

export function readPeriod(params: { period?: string; from?: string; to?: string }, today: string): Period {
  const { period, from, to } = params;
  if (period === "custom" && isDate(from) && isDate(to)) {
    const [start, end] = from <= to ? [from, to] : [to, from];
    const earliest = addDays(end, -LONGEST_DAYS);
    return { name: "custom", from: start < earliest ? earliest : start, to: end };
  }
  if (period === "7") return { name: "7", from: addDays(today, -6), to: today };
  if (period === "month") return { name: "month", from: monthStart(monthOf(today)), to: today };
  if (period === "year") return { name: "year", from: `${today.slice(0, 4)}-01-01`, to: today };
  return { name: "30", from: addDays(today, -29), to: today };
}

/** Months only make sense next to other months, so a short period shows the six up to its end. */
export function monthRange({ from, to }: Period): { from: string; to: string } {
  const six = monthStart(addMonths(monthOf(to), -5));
  return { from: from < six ? from : six, to };
}

const SHOWN = 5;
export type Slice = { key: string; name: string; amount: number; share: number; categoryIds: (string | null)[] };

/** The five largest categories, and everything else together (PRD M07). */
export function toSlices(totals: { category_id: string | null; amount_minor: number }[], nameOf: (id: string | null) => string): Slice[] {
  const sum = totals.reduce((all, item) => all + item.amount_minor, 0);
  if (sum === 0) return [];
  const slice = (key: string, name: string, items: typeof totals): Slice => {
    const amount = items.reduce((all, item) => all + item.amount_minor, 0);
    return { key, name, amount, share: amount / sum, categoryIds: items.map((item) => item.category_id) };
  };
  // Six categories fit without "Other": a group of one would only hide its name.
  const cut = totals.length <= SHOWN + 1 ? totals.length : SHOWN;
  const top = totals.slice(0, cut).map((item) => slice(item.category_id ?? "none", nameOf(item.category_id), [item]));
  return cut < totals.length ? [...top, slice("other", "বাকি সব", totals.slice(cut))] : top;
}

/** "৳87k", "৳1.2 লাখ": short enough for an axis or the top of a bar. */
export function shortTaka(minor: number): string {
  const taka = Math.abs(minor) / 100;
  const trim = (value: number) => String(Math.round(value * 10) / 10);
  const text =
    taka >= 1e7 ? `${trim(taka / 1e7)}\u00a0কোটি` : taka >= 1e5 ? `${trim(taka / 1e5)}\u00a0লাখ` : taka >= 1000 ? `${trim(taka / 1000)}k` : trim(taka);
  return `${minor < 0 ? "−" : ""}৳${text}`;
}
