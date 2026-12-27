import { Download } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MonthNav } from "@/components/month-nav";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { MonthCalendar } from "@/features/attendance/month-calendar";
import { PlaceButton } from "@/features/attendance/place-form";
import { getMonthRecords, getPlaces } from "@/features/attendance/queries";
import { RateNumber, rateMessage } from "@/features/attendance/rate-line";
import { StatusIcon } from "@/features/attendance/status-icon";
import { STATUS_LABELS } from "@/features/attendance/types";
import { STATUSES } from "@/lib/attendance";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthOf, todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Attendance" };

type PlacePageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> };

export default async function PlacePage({ params, searchParams }: PlacePageProps) {
  await requireAdmin();
  const [{ id }, { month: asked }, places] = await Promise.all([params, searchParams, getPlaces()]);
  const place = places.find((item) => item.id === id);
  if (!place) notFound();

  const today = todayInDhaka();
  const month = isMonth(asked) ? asked : monthOf(today);
  const records = await getMonthRecords(place.id, month);

  return (
    <>
      <PageTitle title={place.name} back="/attendance" />
      <div className="-mt-3 mb-7 px-4 md:px-0">
        <RateNumber place={place} className="text-4xl" />
        <p className="text-muted-foreground">{rateMessage(place)}</p>
      </div>
      <section aria-label="মাসের হাজিরা" className="mb-6">
        <div className="mb-2 px-4 md:px-0">
          <MonthNav path={`/attendance/${place.id}`} month={month} />
        </div>
        <MonthCalendar place={place} month={month} records={records} today={today} />
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-4 text-sm text-muted-foreground md:px-0">
          {STATUSES.map((status) => (
            <li key={status} className="inline-flex items-center gap-1.5">
              <StatusIcon status={status} />
              {STATUS_LABELS[status]}
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-2 px-4 md:px-0">
        <PlaceButton place={place} />
        <Button asChild variant="outline" size="sm">
          <a href={`/attendance/${place.id}/export`} download>
            <Download aria-hidden /> CSV নামান
          </a>
        </Button>
      </div>
    </>
  );
}
