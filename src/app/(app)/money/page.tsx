import type { Metadata } from "next";
import Link from "next/link";
import { MonthNav } from "@/components/month-nav";
import { PageTitle } from "@/components/page-title";
import { AccountList } from "@/features/money/account-list";
import { EntryList } from "@/features/money/entry-list";
import {
  getAccounts,
  getCategories,
  getMoneyChoices,
  getMonthTotals,
  getTransactions,
} from "@/features/money/queries";
import { TotalBalance } from "@/features/money/total-balance";
import { getSettings } from "@/features/settings/queries";
import { requireAdmin } from "@/lib/auth/session";
import { isMonth, monthOf, todayInDhaka } from "@/lib/dates";
import { formatTaka } from "@/lib/money";

export const metadata: Metadata = { title: "Money" };

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const today = todayInDhaka();
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : monthOf(today);

  const [accounts, categories, choices, transactions, totals, settings] = await Promise.all([
    getAccounts(),
    getCategories(),
    getMoneyChoices(),
    getTransactions(month),
    getMonthTotals(month),
    getSettings(),
  ]);
  const total = accounts.reduce((sum, account) => sum + account.balance_minor, 0);

  if (accounts.length === 0) {
    return (
      <>
        <PageTitle title="Money">
          Cash, bKash বা bank, যেখানে টাকা আছে সেটা আগে যোগ করুন। তারপর আয় ও ব্যয় লেখা যাবে।
        </PageTitle>
        <AccountList accounts={accounts} hidden={false} today={today} />
      </>
    );
  }

  return (
    <>
      <header className="mb-5 px-4 md:px-0">
        <h1 className="text-lg text-muted-foreground">মোট balance</h1>
        <TotalBalance minor={total} hidden={settings.hide_balance} />
      </header>
      <section aria-label="Account" className="mb-9">
        <AccountList accounts={accounts} hidden={settings.hide_balance} today={today} />
      </section>

      <section aria-label="মাসের হিসাব">
        <div className="mb-5 px-4 md:px-0">
          <MonthNav path="/money" month={month} />
          <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Total label="আয়" minor={totals.income_minor} />
            <Total label="ব্যয়" minor={totals.expense_minor} />
            <Total label="থাকল" minor={totals.income_minor - totals.expense_minor} />
          </dl>
        </div>
        {transactions.length > 0 ? (
          <EntryList
            transactions={transactions}
            accounts={accounts}
            categories={categories}
            choices={choices}
            today={today}
          />
        ) : (
          <p className="px-4 text-center text-muted-foreground md:px-0">
            এই মাসে কোনো entry নেই। + button চেপে যোগ করুন।
          </p>
        )}
        <nav aria-label="Money-র অন্য page" className="mt-6 flex flex-wrap gap-x-6 px-4 md:px-0">
          {[
            ["/budget", "Budget"],
            ["/loans", "দেনা-পাওনা"],
            ["/analytics", "Chart দেখুন"],
            ["/money/recurring", "Recurring"],
            ["/money/categories", "Category"],
            ["/money/import", "CSV থেকে আনুন"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center font-medium text-primary">
              {label}
            </Link>
          ))}
        </nav>
      </section>
    </>
  );
}

function Total({ label, minor }: { label: string; minor: number }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{formatTaka(minor)}</dd>
    </div>
  );
}
