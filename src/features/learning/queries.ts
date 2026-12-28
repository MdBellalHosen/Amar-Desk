import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Course, StudyLog } from "./types";

type Stats = Pick<Course, "lessons_done" | "minutes_total" | "minutes_week">;

export async function getCourses(): Promise<Course[]> {
  const supabase = await createClient();
  const [courses, stats] = await Promise.all([
    rows<Omit<Course, keyof Stats>>(
      supabase
        .from("courses")
        .select("id,title,url,lessons_total,lessons_before,note,archived_at")
        .order("created_at", { ascending: false }),
    ),
    rows<Stats & { course_id: string }>(supabase.rpc("course_stats")),
  ]);
  const statsOf = new Map(stats.map(({ course_id, ...stat }) => [course_id, stat]));
  return courses.map((course) => ({
    ...course,
    ...(statsOf.get(course.id) ?? { lessons_done: course.lessons_before, minutes_total: 0, minutes_week: 0 }),
  }));
}

export const LOGS_SHOWN = 10;

/** One course's latest entries, for its sheet. */
export async function getStudyLogs(courseId: string): Promise<StudyLog[]> {
  const supabase = await createClient();
  return rows<StudyLog>(
    supabase
      .from("study_logs")
      .select("id,course_id,studied_on,minutes,lessons")
      .eq("course_id", courseId)
      .order("studied_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(LOGS_SHOWN),
  );
}
