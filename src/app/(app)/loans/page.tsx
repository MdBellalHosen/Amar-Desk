import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddLoan, LoanList } from "@/features/loans/loan-list";
import { getLoans } from "@/features/loans/queries";
import type { Direction } from "@/features/loans/types";
import { getMoneyChoices } from "@/features/money/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";
import { formatTaka } from "@/lib/money";

export const metadata: Metadata = { title: "দেনা-পাওনা" };

export default async function LoansPage() {
  await requireAdmin();
  const [loans, choices] = await Promise.all([getLoans(), getMoneyChoices()]);
  const today = todayInDhaka();
  const open = loans.filter((loan) => loan.left_minor > 0);
  const settled = loans.filter((loan) => loan.left_minor === 0);
  const left = (direction: Direction) =>
    open.filter((loan) => loan.direction === direction).reduce((sum, loan) => sum + loan.left_minor, 0);

  return (
    <>
      <PageTitle title="দেনা-পাওনা" back="/money">
        {loans.length === 0 && "কে আপনাকে কত দেবে, আর আপনি কাকে কত দেবেন, এখানে লিখে রাখুন। অল্প অল্প করে শোধ হলেও হিসাব থাকবে।"}
      </PageTitle>
      {open.length > 0 && (
        <dl className="mb-6 grid grid-cols-2 gap-3 px-4 md:px-0">
          {(["lent", "borrowed"] as const).map((direction) => (
            <div key={direction}>
              <dt className="text-sm text-muted-foreground">{direction === "lent" ? "মোট পাব" : "মোট দেব"}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatTaka(left(direction))}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mb-5 px-4 md:px-0">
        <AddLoan choices={choices} today={today} />
      </div>
      {open.length > 0 && <LoanList loans={open} choices={choices} today={today} />}
      {settled.length > 0 && (
        <section aria-labelledby="settled" className="mt-9">
          <h2 id="settled" className="mb-2 px-4 text-xl font-semibold md:px-0">
            মিটে গেছে
          </h2>
          <LoanList loans={settled} choices={choices} today={today} />
        </section>
      )}
    </>
  );
}
