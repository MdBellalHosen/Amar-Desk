import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnalyticsView } from "@/features/analytics/analytics-view";
import { monthRange, PERIODS, readPeriod, toSlices } from "@/features/analytics/period";
import { getAttendanceByMonth, getMoneyAnalytics } from "@/features/analytics/queries";
import { getPlaces } from "@/features/attendance/queries";
import { getBudgets } from "@/features/budget/queries";
import { getHabitDays, getHabits } from "@/features/habits/queries";
import { heatmapStart } from "@/features/habits/types";
import { getAccounts, getCategories } from "@/features/money/queries";
import { getSettings } from "@/features/settings/queries";
import { requireAdmin } from "@/lib/auth/session";
import { monthOf, todayInDhaka } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };

type AnalyticsPageProps = { searchParams: Promise<{ period?: string; from?: string; to?: string }> };

export default async function AnalyticsPage({ searchParams }: AnalyticsPageProps) {
  await requireAdmin();
  const params = await searchParams;
  const today = todayInDhaka();
  const period = readPeriod(params, today);
  const custom = params.period === "custom";
  const months = monthRange(period);

  const [money, accounts, categories, allPlaces, settings, budgets, habits, habitDays] = await Promise.all([
    getMoneyAnalytics(period, months),
    getAccounts(),
    getCategories(),
    getPlaces(),
    getSettings(),
    getBudgets(monthOf(today)),
    getHabits(),
    getHabitDays(heatmapStart(today), today),
  ]);
  const places = await Promise.all(
    allPlaces
      .filter((place) => !place.archived_at)
      .map(async (place) => ({
        id: place.id,
        name: place.name,
        target: place.target_percent,
        months: (await getAttendanceByMonth(place.id, months)).map((month) => ({
          ...month,
          rate: month.total === 0 ? null : Math.floor((month.attended / month.total) * 100),
        })),
      })),
  );
  const names = new Map(categories.map((category) => [category.id, category.name]));

  if (accounts.length === 0 && places.length === 0 && habits.length === 0) {
    return (
      <PageTitle title="Analytics" back="/money">
        Account বা class যোগ করে কয়েকটা entry দিলে এখানে chart আসবে।
      </PageTitle>
    );
  }

  return (
    <>
      <PageTitle title="Analytics" back="/money" />
      <div className="mb-8 px-4 md:px-0">
        <nav aria-label="সময়" className="flex flex-wrap gap-1.5">
          {PERIODS.map(({ value, label }) => {
            const current = custom ? value === "custom" : value === period.name;
            return (
              <Link
                key={value}
                href={value === "custom" ? `/analytics?period=custom&from=${period.from}&to=${period.to}` : `/analytics?period=${value}`}
                scroll={false}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-md border bg-card px-3 transition-colors",
                  current && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>
        {custom && (
          <form action="/analytics" className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="period" value="custom" />
            <DateInput label="শুরু" name="from" value={period.from} />
            <DateInput label="শেষ" name="to" value={period.to} />
            <Button type="submit" variant="outline">
              দেখান
            </Button>
          </form>
        )}
      </div>
      <AnalyticsView
        key={`${period.from}/${period.to}`}
        today={today}
        from={period.from}
        to={period.to}
        hideBalance={settings.hide_balance}
        balance={money.balance}
        byMonth={money.byMonth}
        slices={toSlices(money.spending, (id) => (id ? (names.get(id) ?? "অজানা") : "Category ছাড়া"))}
        places={places}
        budgets={budgets}
        habits={habits.filter((habit) => !habit.archived_at)}
        habitDays={habitDays}
      />
    </>
  );
}

function DateInput({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <Input id={name} name={name} type="date" required defaultValue={value} key={value} />
    </div>
  );
}
