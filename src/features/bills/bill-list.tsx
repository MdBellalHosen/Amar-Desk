"use client";

import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { MoneyChoices } from "@/features/money/types";
import { friendlyDate } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import { BillForm, PayForm } from "./bill-forms";
import { type Bill, CYCLES, daysLeft, dueText } from "./types";

type BillListProps = { bills: Bill[]; choices: MoneyChoices; today: string };
type Opened = { bill: Bill; paying: boolean };

/** Rows open the bill. The button beside each one pays it. */
export function BillList({ bills, choices, today }: BillListProps) {
  const [opened, setOpened] = useState<Opened>();
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {bills.map((bill) => {
          const near = daysLeft(bill.next_due_on, today) <= 3;
          return (
            <li key={bill.id}>
              <ReceiptText aria-hidden className="size-5 text-primary" />
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setOpened({ bill, paying: false })} className="min-h-11 min-w-0 flex-1 text-left">
                  <span className="block truncate">
                    {bill.name} <span className="font-medium tabular-nums">{formatTaka(bill.amount_minor)}</span>
                  </span>
                  <span className={cn("block text-sm", bill.next_due_on <= today ? "text-destructive" : "text-muted-foreground")}>
                    {near ? dueText(bill.next_due_on, today) : friendlyDate(bill.next_due_on, today)},{" "}
                    {CYCLES.find(({ value }) => value === bill.cycle)?.label}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant={near ? "default" : "outline"}
                  aria-label={`${bill.name}: দিয়েছি`}
                  onClick={() => setOpened({ bill, paying: true })}
                >
                  দিয়েছি
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.bill.name}>
            <div className="mt-4">
              {opened.paying ? (
                <PayForm bill={opened.bill} choices={choices} today={today} onDone={close} />
              ) : (
                <BillForm bill={opened.bill} choices={choices} today={today} onDone={close} />
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export function AddBill({ choices, today }: Omit<BillListProps, "bills">) {
  return (
    <AddSheet label="Bill যোগ করুন" title="নতুন bill">
      {(close) => <BillForm choices={choices} today={today} onDone={close} />}
    </AddSheet>
  );
}
