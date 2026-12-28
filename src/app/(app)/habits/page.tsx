import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddHabit, HabitList } from "@/features/habits/habit-list";
import { Heatmap } from "@/features/habits/heatmap";
import { getHabitDays, getHabits } from "@/features/habits/queries";
import { heatmapStart } from "@/features/habits/types";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Habits" };

export default async function HabitsPage() {
  await requireAdmin();
  const today = todayInDhaka();
  const [habits, days] = await Promise.all([getHabits(), getHabitDays(heatmapStart(today), today)]);
  const active = habits.filter((habit) => !habit.archived_at);
  const archived = habits.filter((habit) => habit.archived_at);
  return (
    <>
      <PageTitle title="Habits" back="/more">
        {habits.length === 0 && "যে কাজ রোজ বা প্রতি সপ্তাহে করতে চান, যোগ করুন। টিক দিলে দেখাবে টানা কত দিন হলো।"}
      </PageTitle>
      <div className="mb-5 px-4 md:px-0">
        <AddHabit />
      </div>
      {active.length > 0 && (
        <>
          <HabitList habits={active} days={days} today={today} />
          <section aria-labelledby="heatmap" className="mt-9 px-4 md:px-0">
            <h2 id="heatmap" className="mb-3 text-xl font-semibold">
              কতটা নিয়মিত
            </h2>
            <Heatmap habits={active} days={days} today={today} />
          </section>
        </>
      )}
      {archived.length > 0 && (
        <section aria-labelledby="archived" className="mt-9">
          <h2 id="archived" className="mb-2 px-4 text-xl font-semibold md:px-0">
            তুলে রাখা
          </h2>
          <HabitList habits={archived} days={days} today={today} />
        </section>
      )}
    </>
  );
}
