import { addDays } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";

export type Cycle = "weekly" | "monthly" | "yearly";

export type Bill = {
  id: string;
  name: string;
  amount_minor: number;
  cycle: Cycle;
  next_due_on: string;
  account_id: string | null;
  category_id: string | null;
  remind_days: number | null;
  note: string | null;
};

export const CYCLES = [
  { value: "monthly", label: "প্রতি মাসে" },
  { value: "weekly", label: "প্রতি সপ্তাহে" },
  { value: "yearly", label: "প্রতি বছর" },
] as const;

export const REMIND_CHOICES = [
  { value: "1", label: "আগের দিন" },
  { value: "3", label: "৩ দিন আগে" },
  { value: "7", label: "৭ দিন আগে" },
  { value: "0", label: "শুধু শেষ দিন" },
  { value: "", label: "মনে করাতে হবে না" },
] as const;

/** Days from `today` to the due date. Below zero: late. */
export const daysLeft = (due: string, today: string) => Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);

/** "আজ শেষ দিন", "৩ দিন বাকি", "২ দিন পার হয়েছে". For the list and for the notification. */
export function dueText(due: string, today: string): string {
  if (due === today) return "আজ শেষ দিন";
  if (due === addDays(today, 1)) return "কাল শেষ দিন";
  const days = daysLeft(due, today);
  return days > 0 ? `${toBanglaDigits(days)} দিন বাকি` : `${toBanglaDigits(-days)} দিন পার হয়েছে`;
}
