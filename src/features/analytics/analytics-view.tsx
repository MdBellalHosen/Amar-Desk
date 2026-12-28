"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useState, useTransition } from "react";
import { Choice } from "@/components/choice";
import { FormError } from "@/components/form-error";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { BudgetMeter } from "@/features/budget/budget-list";
import { type Budget, budgetText } from "@/features/budget/types";
import { Heatmap } from "@/features/habits/heatmap";
import type { Habit, HabitDay } from "@/features/habits/types";
import { isIncoming } from "@/features/money/types";
import { addDays, addMonths, friendlyDate, monthName, monthStart } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";
import { type EntryFilter, findEntries, type FoundEntry } from "./actions";
import type { AttendanceMonth } from "./charts";
import type { Slice } from "./period";

// The chart code is large, so it loads only when this page opens (PRD 9).
const loading = () => <div className="h-56 rounded-md bg-muted motion-safe:animate-pulse" />;
const BalanceChart = dynamic(() => import("./charts").then((m) => m.BalanceChart), { ssr: false, loading });
const MoneyBars = dynamic(() => import("./charts").then((m) => m.MoneyBars), { ssr: false, loading });
const SpendingDonut = dynamic(() => import("./charts").then((m) => m.SpendingDonut), { ssr: false, loading });
const AttendanceBars = dynamic(() => import("./charts").then((m) => m.AttendanceBars), { ssr: false, loading });

type AnalyticsViewProps = {
  today: string;
  from: string;
  to: string;
  hideBalance: boolean;
  balance: { day: string; balance_minor: number }[];
  byMonth: { month: string; income_minor: number; expense_minor: number }[];
  slices: Slice[];
  places: { id: string; name: string; target: number; months: AttendanceMonth[] }[];
  /** Always this month: a limit is for a whole month. */
  budgets: Budget[];
  habits: Habit[];
  habitDays: HabitDay[];
};

type Opened = { title: string; entries?: FoundEntry[]; error?: string };

export function AnalyticsView({ today, from, to, hideBalance, balance, byMonth, slices, places, budgets, habits, habitDays }: AnalyticsViewProps) {
  const [opened, setOpened] = useState<Opened>();
  const [placeId, setPlaceId] = useState(places[0]?.id ?? "");
  const [, startTransition] = useTransition();
  const place = places.find((item) => item.id === placeId);
  const spent = slices.reduce((sum, slice) => sum + slice.amount, 0);

  function show(title: string, filter: EntryFilter) {
    setOpened({ title });
    startTransition(async () => {
      const entries = await findEntries(filter).catch(() => null);
      setOpened((now) => now && (entries ? { title, entries } : { title, error: "তালিকা আনা গেল না। আবার চেষ্টা করুন।" }));
    });
  }

  const hasMoney = byMonth.some((month) => month.income_minor + month.expense_minor > 0);
  return (
    <div className="space-y-11 px-4 md:px-0">
      <ChartSection id="balance" title="Balance কীভাবে বদলাচ্ছে">
        {hideBalance ? (
          <p className="text-muted-foreground">Balance এখন লুকানো। Home-এ চোখের চিহ্ন চেপে আবার দেখান।</p>
        ) : (
          <>
            <BalanceChart points={balance} onPick={(day) => show(friendlyDate(day, today), { from: day, to: day })} />
            <Numbers
              head={["তারিখ", "Balance"]}
              // Only the days on which something changed.
              rows={balance
                .filter((point, i) => i === 0 || point.balance_minor !== balance[i - 1].balance_minor)
                .map((point) => [friendlyDate(point.day, today), formatTaka(point.balance_minor)])}
            />
          </>
        )}
      </ChartSection>

      <ChartSection id="months" title="মাসে কত আয়, কত ব্যয়">
        {hasMoney ? (
          <>
            <MoneyBars
              months={byMonth}
              onPick={(month) =>
                show(monthName(month.slice(0, 7)), {
                  from: month,
                  to: addDays(monthStart(addMonths(month.slice(0, 7), 1)), -1),
                })
              }
            />
            <Numbers
              head={["মাস", "আয়", "ব্যয়"]}
              rows={byMonth.map((m) => [monthName(m.month.slice(0, 7)), formatTaka(m.income_minor), formatTaka(m.expense_minor)])}
            />
          </>
        ) : (
          <p className="text-muted-foreground">এই সময়ে কোনো আয় বা ব্যয় নেই।</p>
        )}
      </ChartSection>

      <ChartSection id="spending" title="কোন খাতে বেশি খরচ">
        {slices.length > 0 ? (
          <SpendingDonut
            slices={slices}
            total={spent}
            onPick={(slice) => show(slice.name, { from, to, categoryIds: slice.categoryIds })}
          />
        ) : (
          <p className="text-muted-foreground">এই সময়ে কোনো খরচ নেই।</p>
        )}
      </ChartSection>

      <ChartSection id="budget" title="এই মাসের budget কতটা শেষ">
        {budgets.length > 0 ? (
          <ul className="space-y-4">
            {budgets.map((budget) => (
              <li key={budget.category_id}>
                <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
                  {budget.name}
                  <span className="text-sm text-muted-foreground">{budgetText(budget)}</span>
                </p>
                <BudgetMeter budget={budget} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            কোনো সীমা বসানো নেই।{" "}
            <Link href="/budget" className="font-medium text-primary underline underline-offset-4">
              Budget বসান
            </Link>
          </p>
        )}
      </ChartSection>

      {place && (
        <ChartSection id="attendance" title="Attendance কেমন">
          {places.length > 1 && (
            <Choice
              legend="Class"
              hideLegend
              name="place"
              layout="wrap"
              options={places.map(({ id, name }) => ({ value: id, label: name }))}
              value={placeId}
              onChange={setPlaceId}
              className="mb-3"
            />
          )}
          {place.months.some((month) => month.total > 0) ? (
            <>
              <AttendanceBars months={place.months} target={place.target} />
              <Numbers
                head={["মাস", "হার", "Class"]}
                rows={place.months.map((m) => [
                  monthName(m.month.slice(0, 7)),
                  m.rate === null ? "নেই" : `${toBanglaDigits(m.rate)}%`,
                  `${toBanglaDigits(m.attended)}/${toBanglaDigits(m.total)}`,
                ])}
              />
            </>
          ) : (
            <p className="text-muted-foreground">এই সময়ে কোনো হাজিরা নেই।</p>
          )}
        </ChartSection>
      )}

      {habits.length > 0 && (
        <ChartSection id="habits" title="Habit কতটা নিয়মিত">
          <Heatmap habits={habits} days={habitDays} today={today} />
        </ChartSection>
      )}

      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title={opened.title}>
            <div className="mt-3">
              <FormError>{opened.error}</FormError>
              {!opened.entries && !opened.error && <p className="text-muted-foreground">আসছে…</p>}
              {opened.entries?.length === 0 && <p className="text-muted-foreground">কোনো আয় বা ব্যয় নেই।</p>}
              <ul className="divide-y">
                {opened.entries?.map((entry) => {
                  const incoming = isIncoming(entry.type);
                  return (
                    <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate">{entry.title}</span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {friendlyDate(entry.occurred_on, today)}, {entry.detail}
                        </span>
                      </span>
                      <span className={incoming ? "shrink-0 font-medium text-primary tabular-nums" : "shrink-0 font-medium tabular-nums"}>
                        {incoming ? "+" : "−"}
                        {formatTaka(entry.amount_minor)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
}

function ChartSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The same numbers as text, for anyone who cannot use the picture. */
function Numbers({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-1">
      <summary className="min-h-11 content-center text-sm text-muted-foreground">সংখ্যায় দেখুন</summary>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr>
              {head.map((name) => (
                <th key={name} scope="col" className="py-1.5 pr-3 text-sm font-medium text-muted-foreground">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t">
                {row.map((cell, j) => (
                  <td key={j} className="py-1.5 pr-3">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
