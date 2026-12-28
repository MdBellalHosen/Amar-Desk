import type { Metadata } from "next";
import Link from "next/link";
import { Meter } from "@/components/meter";
import { MonthNav } from "@/components/month-nav";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { BudgetList, CopyBudgets } from "@/features/budget/budget-list";
import { getBudgets, getEarlierBudget } from "@/features/budget/queries";
import { budgetText, budgetTone } from "@/features/budget/types";
import { getCategories } from "@/features/money/queries";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthOf, todayInDhaka } from "@/lib/dates";
import { formatTaka } from "@/lib/money";

export const metadata: Metadata = { title: "Budget" };

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : monthOf(todayInDhaka());
  const [budgets, categories, earlier] = await Promise.all([getBudgets(month), getCategories(), getEarlierBudget(month)]);

  const limited = new Set(budgets.map((budget) => budget.category_id));
  const without = categories
    .filter((category) => category.kind === "expense" && !category.archived_at && !limited.has(category.id))
    .map((category) => ({ category_id: category.id, name: category.name }));
  const total = {
    spent_minor: budgets.reduce((sum, budget) => sum + budget.spent_minor, 0),
    limit_minor: budgets.reduce((sum, budget) => sum + budget.limit_minor, 0),
  };

  if (categories.length === 0) {
    return (
      <>
        <PageTitle title="Budget" back="/money">
          খরচের খাত ধরে মাসের সীমা বসাতে আগে একটা account লাগবে।
        </PageTitle>
        <div className="px-4 md:px-0">
          <Button asChild>
            <Link href="/money">Account যোগ করুন</Link>
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle title="Budget" back="/money">
        {budgets.length === 0 && "কোন খাতে মাসে সর্বোচ্চ কত খরচ করবেন ঠিক করে রাখুন। ৮০% আর ১০০% হলে জানাব।"}
      </PageTitle>
      <div className="mb-6 px-4 md:px-0">
        <MonthNav path="/budget" month={month} />
        {budgets.length > 0 && (
          <div className="mt-3">
            <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-2xl font-semibold tabular-nums">{formatTaka(total.spent_minor)}</span>
              <span className="text-muted-foreground">{formatTaka(total.limit_minor)}-এর মধ্যে</span>
            </p>
            <Meter
              label="সব খাত মিলে"
              text={budgetText(total)}
              value={total.spent_minor}
              max={total.limit_minor}
              tone={budgetTone(total)}
            />
            <p className="mt-1.5 text-sm text-muted-foreground">{budgetText(total)}</p>
          </div>
        )}
        {earlier && without.some((category) => earlier.categoryIds.includes(category.category_id)) && (
          <div className="mt-4">
            <CopyBudgets month={month} from={earlier.month} />
          </div>
        )}
      </div>
      <BudgetList month={month} budgets={budgets} without={without} />
    </>
  );
}
