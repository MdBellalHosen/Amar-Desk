import { daysLeft } from "@/features/bills/types";
import { addDays, daysInMonth, longDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";

export type Contact = {
  id: string;
  name: string;
  phone: string | null;
  relation: string | null;
  birth_month: number | null;
  birth_day: number | null;
  /** Often not known. */
  birth_year: number | null;
  note: string | null;
};

const two = (value: number) => String(value).padStart(2, "0");

/** The birthday in one year. 29 February is kept on the 28th in the other years, like in the database. */
function birthdayIn(year: number, month: number, day: number): string {
  const inMonth = `${year}-${two(month)}`;
  return `${inMonth}-${two(Math.min(day, Number(daysInMonth(inMonth))))}`;
}

/** Today or later. Null when the birthday is not known. */
export function nextBirthday({ birth_month, birth_day }: Contact, today: string): string | null {
  if (!birth_month || !birth_day) return null;
  const year = Number(today.slice(0, 4));
  const thisYear = birthdayIn(year, birth_month, birth_day);
  return thisYear >= today ? thisYear : birthdayIn(year + 1, birth_month, birth_day);
}

/** "আজ জন্মদিন, ২৮ হলো", "৩ দিন পরে জন্মদিন", "জন্মদিন ১২ মে". */
export function birthdayText(contact: Contact, today: string): string | null {
  const next = nextBirthday(contact, today);
  if (!next) return null;
  const age = contact.birth_year ? Number(next.slice(0, 4)) - contact.birth_year : 0;
  const turns = age > 0 ? `, ${toBanglaDigits(age)} ${next === today ? "হলো" : "হবে"}` : "";
  if (next === today) return `আজ জন্মদিন${turns}`;
  if (next === addDays(today, 1)) return `কাল জন্মদিন${turns}`;
  const days = daysLeft(next, today);
  return days <= 30 ? `${toBanglaDigits(days)} দিন পরে জন্মদিন${turns}` : `জন্মদিন ${longDate(next)}`;
}

/** Only what a phone can dial. */
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+*#]/g, "")}`;
