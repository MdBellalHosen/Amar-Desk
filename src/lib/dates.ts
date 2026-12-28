import { toBanglaDigits } from "./digits";

// Dates are plain "YYYY-MM-DD" text in Dhaka time, so a phone in another time zone
// or a server in UTC never moves an entry to the wrong day.

export const TIME_ZONE = "Asia/Dhaka";
const DAY = 86_400_000;

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
const fromUtc = (date: Date) => date.toISOString().slice(0, 10);

export const isDate = (text: unknown): text is string =>
  typeof text === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  !Number.isNaN(toUtc(text).getTime()) &&
  fromUtc(toUtc(text)) === text;

export const todayInDhaka = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, dateStyle: "short" }).format(now);

export const addDays = (date: string, days: number) => fromUtc(new Date(toUtc(date).getTime() + days * DAY));

/** 0 is Sunday. */
export const weekdayOf = (date: string) => toUtc(date).getUTCDay();

export const monthOf = (date: string) => date.slice(0, 7);
export const monthStart = (month: string) => `${month}-01`;
export const isMonth = (text: unknown): text is string =>
  typeof text === "string" && isDate(`${text}-01`);

export function addMonths(month: string, count: number) {
  const start = toUtc(monthStart(month));
  start.setUTCMonth(start.getUTCMonth() + count);
  return fromUtc(start).slice(0, 7);
}

export function daysInMonth(month: string) {
  return addDays(monthStart(addMonths(month, 1)), -1).slice(8);
}

export const WEEKDAYS = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"];

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("bn-BD", { timeZone: "UTC", ...options });
  return (date: string) => formatter.format(toUtc(date));
};
export const longDate = format({ day: "numeric", month: "long" });
export const weekdayName = format({ weekday: "long" });
const monthAndYear = format({ month: "long", year: "numeric" });
const fullDate = format({ day: "numeric", month: "long", year: "numeric" });
const MONTHS = ["জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগ", "সেপ্ট", "অক্টো", "নভে", "ডিসে"];
/** For a list to choose from. */
export const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => format({ month: "long" })(`2000-${String(i + 1).padStart(2, "0")}-01`));
/** For a chart axis, where the full name does not fit. Takes a date or a month. */
export const shortMonth = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1];
export const shortDate = (date: string) => `${toBanglaDigits(Number(date.slice(8)))} ${shortMonth(date)}`;
export const monthName = (month: string) => monthAndYear(monthStart(month));

/** আজ, গতকাল, আগামীকাল, or the date. The year shows only when it is not this year. */
export function friendlyDate(date: string, today: string) {
  if (date === today) return "আজ";
  if (date === addDays(today, -1)) return "গতকাল";
  if (date === addDays(today, 1)) return "আগামীকাল";
  return date.slice(0, 4) === today.slice(0, 4) ? longDate(date) : fullDate(date);
}

/** "17:05:00" gives "৫:০৫ PM". */
export function clockText(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return toBanglaDigits(`${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`);
}
