import { addDays, weekdayOf } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";

export type Frequency = "daily" | "weekly";

export type Habit = {
  id: string;
  name: string;
  frequency: Frequency;
  /** Only for a weekly habit. */
  times_per_week: number;
  archived_at: string | null;
  /** Days in a row, or weeks in a row. */
  current_streak: number;
  best_streak: number;
};

/** Which habits were done on a day. Days without any are left out. */
export type HabitDay = { day: string; habit_ids: string[] };

export const weekStart = (date: string) => addDays(date, -weekdayOf(date));

/** The heatmap shows this many whole weeks, with this one at the end. */
export const WEEKS = 20;
export const heatmapStart = (today: string) => addDays(weekStart(today), -7 * (WEEKS - 1));

/** "টানা ৫ দিন, সেরা ১২ দিন". For a weekly habit in weeks, with how this week stands. */
export function habitText(habit: Habit, days: HabitDay[], today: string): string {
  const { frequency, times_per_week, current_streak, best_streak } = habit;
  const unit = frequency === "daily" ? "দিন" : "সপ্তাহ";
  const thisWeek = days.filter(({ day, habit_ids }) => day >= weekStart(today) && day <= today && habit_ids.includes(habit.id)).length;
  return [
    frequency === "weekly" && `এই সপ্তাহে ${toBanglaDigits(thisWeek)}/${toBanglaDigits(times_per_week)}`,
    current_streak > 0 ? `টানা ${toBanglaDigits(current_streak)} ${unit}` : best_streak > 0 ? "আবার শুরু করুন" : "এখনো শুরু হয়নি",
    best_streak > 0 && `সেরা ${toBanglaDigits(best_streak)} ${unit}`,
  ]
    .filter(Boolean)
    .join(", ");
}
