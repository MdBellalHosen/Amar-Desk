"use client";

import { ArrowDownLeft, ArrowUpRight, Check, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { MoneyChoices } from "@/features/money/types";
import { friendlyDate } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import { LoanForm, PayLoanForm, PaymentHistory } from "./loan-forms";
import { type Loan, LOAN_SIDE, loanDueText } from "./types";

type LoanListProps = { loans: Loan[]; choices: MoneyChoices; today: string };

/** Rows open the loan. The button beside each one writes a payment. */
export function LoanList({ loans, choices, today }: LoanListProps) {
  const [opened, setOpened] = useState<{ id: string; paying: boolean }>();
  const loan = loans.find((item) => item.id === opened?.id); // the fresh one, after a payment is deleted
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {loans.map((item) => {
          const lent = item.direction === "lent";
          const settled = item.left_minor === 0;
          const Icon = settled ? Check : lent ? ArrowDownLeft : ArrowUpRight;
          const late = !settled && item.due_on !== null && item.due_on <= today;
          return (
            <li key={item.id}>
              <Icon aria-hidden className={cn("size-5", lent && !settled ? "text-primary" : "text-muted-foreground")} />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpened({ id: item.id, paying: false })}
                  className="min-h-11 min-w-0 flex-1 text-left"
                >
                  <span className="block truncate">
                    {item.person}{" "}
                    <span className={cn("font-medium tabular-nums", settled && "font-normal text-muted-foreground")}>
                      {formatTaka(settled ? item.amount_minor : item.left_minor)}
                    </span>
                  </span>
                  <span className={cn("block text-sm", late ? "text-destructive" : "text-muted-foreground")}>
                    {settled
                      ? `শোধ হয়েছে ${friendlyDate(item.payments[0].paid_on, today)}`
                      : [
                          item.paid_minor > 0 && `${formatTaka(item.amount_minor)}-এর মধ্যে বাকি`,
                          item.due_on ? loanDueText(item.due_on, today) : "তারিখ ঠিক হয়নি",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                  </span>
                </button>
                {!settled && (
                  <Button
                    size="sm"
                    variant={late ? "default" : "outline"}
                    aria-label={`${item.person}: ${lent ? "ফেরত পেয়েছি" : "ফেরত দিয়েছি"}`}
                    onClick={() => setOpened({ id: item.id, paying: true })}
                  >
                    {lent ? "পেয়েছি" : "দিয়েছি"}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(loan)} onOpenChange={(open) => !open && close()}>
        {loan && (
          <SheetContent title={`${loan.person}: ${LOAN_SIDE[loan.direction]}`}>
            <div className="mt-4">
              {opened?.paying ? (
                <PayLoanForm loan={loan} choices={choices} today={today} onDone={close} />
              ) : (
                <>
                  <PaymentHistory loan={loan} today={today} />
                  <LoanForm loan={loan} choices={choices} today={today} onDone={close} />
                </>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export function AddLoan({ choices, today }: Omit<LoanListProps, "loans">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> নতুন ধার লিখুন
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="নতুন ধার">
          <div className="mt-4">
            <LoanForm choices={choices} today={today} onDone={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
