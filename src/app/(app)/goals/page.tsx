import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddGoal, GoalList } from "@/features/goals/goal-list";
import { getGoals } from "@/features/goals/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Goals" };

export default async function GoalsPage() {
  await requireAdmin();
  const goals = await getGoals();
  return (
    <>
      <PageTitle title="Goals" back="/more">
        {goals.length === 0 && "Laptop-এর টাকা জমানো বা বছরে ১২টা বই পড়া: লক্ষ্য আর শেষ তারিখ দিন, মাসে কত লাগবে হিসাব করে দেখাব।"}
      </PageTitle>
      <div className="mb-5 px-4 md:px-0">
        <AddGoal />
      </div>
      {goals.length > 0 && <GoalList goals={goals} today={todayInDhaka()} />}
    </>
  );
}
