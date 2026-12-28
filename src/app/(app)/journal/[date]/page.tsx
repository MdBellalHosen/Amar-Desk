import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { JournalDay } from "@/features/journal/journal-day";
import { getJournalDay } from "@/features/journal/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { addDays, friendlyDate, isDate, monthOf, todayInDhaka, weekdayName } from "@/lib/dates";

export const metadata: Metadata = { title: "Journal" };

export default async function JournalDayPage({ params }: { params: Promise<{ date: string }> }) {
  await requireAdmin();
  const { date } = await params;
  const today = todayInDhaka();
  if (!isDate(date) || date > today) notFound();
  const [row, keys] = await Promise.all([getJournalDay(date), getVaultKeys()]);
  return (
    <>
      <header className="mb-5 px-4 md:px-0">
        <BackLink href={`/journal?month=${monthOf(date)}`} />
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-lg text-muted-foreground">{weekdayName(date)}</p>
            <h1 className="text-3xl font-semibold">{friendlyDate(date, today)}</h1>
          </div>
          <div className="flex">
            <Button asChild variant="ghost" size="icon">
              <Link href={`/journal/${addDays(date, -1)}`} aria-label="আগের দিন">
                <ChevronLeft aria-hidden />
              </Link>
            </Button>
            {date < today && (
              <Button asChild variant="ghost" size="icon">
                <Link href={`/journal/${addDays(date, 1)}`} aria-label="পরের দিন">
                  <ChevronRight aria-hidden />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <JournalDay key={date} date={date} row={row} keys={keys} />
    </>
  );
}
