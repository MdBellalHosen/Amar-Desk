import type { Metadata } from "next";
import { MonthNav } from "@/components/month-nav";
import { PageTitle } from "@/components/page-title";
import { JournalList } from "@/features/journal/journal-list";
import { getJournalMonth } from "@/features/journal/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthOf, todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Journal" };

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const today = todayInDhaka();
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : monthOf(today);
  const [rows, keys] = await Promise.all([getJournalMonth(month), getVaultKeys()]);
  return (
    <>
      <PageTitle title="Journal" back="/more" />
      <div className="mb-4 px-4 md:px-0">
        <MonthNav path="/journal" month={month} />
      </div>
      <JournalList rows={rows} keys={keys} today={today} />
    </>
  );
}
