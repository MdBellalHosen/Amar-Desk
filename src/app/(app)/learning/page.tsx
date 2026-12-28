import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddCourse, CourseList } from "@/features/learning/course-list";
import { getCourses } from "@/features/learning/queries";
import { timeText } from "@/features/learning/types";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Learning" };

export default async function LearningPage() {
  await requireAdmin();
  const courses = await getCourses();
  const today = todayInDhaka();
  const active = courses.filter((course) => !course.archived_at);
  const archived = courses.filter((course) => course.archived_at);
  const week = courses.reduce((sum, course) => sum + course.minutes_week, 0);
  return (
    <>
      <PageTitle title="Learning" back="/more">
        {courses.length === 0 && "Course বা বই যোগ করুন। কতটা পড়লেন লিখে রাখলে অগ্রগতি আর মোট সময় দেখাব।"}
      </PageTitle>
      {week > 0 && (
        <p className="mb-6 px-4 md:px-0">
          <span className="block text-sm text-muted-foreground">এই সপ্তাহে পড়েছেন</span>
          <span className="text-2xl font-semibold">{timeText(week)}</span>
        </p>
      )}
      <div className="mb-5 px-4 md:px-0">
        <AddCourse />
      </div>
      {active.length > 0 && <CourseList courses={active} today={today} />}
      {archived.length > 0 && (
        <section aria-labelledby="archived" className="mt-9">
          <h2 id="archived" className="mb-2 px-4 text-xl font-semibold md:px-0">
            তুলে রাখা
          </h2>
          <CourseList courses={archived} today={today} />
        </section>
      )}
    </>
  );
}
