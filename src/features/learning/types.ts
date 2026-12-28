import { toBanglaDigits } from "@/lib/digits";

export type StudyLog = { id: string; course_id: string; studied_on: string; minutes: number; lessons: number };

export type Course = {
  id: string;
  title: string;
  url: string | null;
  /** Null: no fixed number of lessons. */
  lessons_total: number | null;
  lessons_before: number;
  note: string | null;
  archived_at: string | null;
  lessons_done: number;
  minutes_total: number;
  minutes_week: number;
};

/** 135 gives "২ ঘণ্টা ১৫ মিনিট". */
export function timeText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${toBanglaDigits(hours)} ঘণ্টা`, (rest > 0 || hours === 0) && `${toBanglaDigits(rest)} মিনিট`].filter(Boolean).join(" ");
}

export const isFinished = (course: Course) => course.lessons_total !== null && course.lessons_done >= course.lessons_total;

export function courseText(course: Course): string {
  const { lessons_total, lessons_done, minutes_total } = course;
  return [
    lessons_total !== null
      ? `${toBanglaDigits(lessons_total)}টার মধ্যে ${toBanglaDigits(lessons_done)}টা lesson`
      : lessons_done > 0 && `${toBanglaDigits(lessons_done)}টা lesson`,
    minutes_total > 0 && timeText(minutes_total),
  ]
    .filter(Boolean)
    .join(", ") || "এখনো শুরু হয়নি";
}
