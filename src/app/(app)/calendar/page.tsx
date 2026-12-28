import type { Metadata } from "next";
import Link from "next/link";
import { MonthNav } from "@/components/month-nav";
import { PageTitle } from "@/components/page-title";
import { CalendarView } from "@/features/calendar/calendar-view";
import { getCalendar } from "@/features/calendar/queries";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthOf, todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const today = todayInDhaka();
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : monthOf(today);
  const events = await getCalendar(month);
  return (
    <>
      <PageTitle title="Calendar" back="/more" />
      <div className="mb-3 px-4 md:px-0">
        <MonthNav path="/calendar" month={month} />
        {month !== monthOf(today) && (
          <p className="text-center">
            <Link href="/calendar" className="inline-flex min-h-11 items-center px-3 font-medium text-primary">
              আজকের দিনে ফিরুন
            </Link>
          </p>
        )}
      </div>
      <CalendarView key={month} month={month} events={events} today={today} />
    </>
  );
}
