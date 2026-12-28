"use client";

import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, HandCoins, Paperclip, Scale } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { friendlyDate } from "@/lib/dates";
import { groupBy } from "@/lib/group";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import { deleteEntry } from "./actions";
import { type EntryDraft, EntryForm } from "./entry-form";
import { type Account, type Category, isIncoming, type MoneyChoices, type Transaction, TYPE_NAMES } from "./types";

type EntryListProps = {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  choices: MoneyChoices;
  today: string;
};

/** One line per entry. The two saved sides of a transfer show as a single line. */
export function EntryList({ transactions, accounts, categories, choices, today }: EntryListProps) {
  const [opened, setOpened] = useState<Transaction>();
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const categoryName = new Map(categories.map((category) => [category.id, category.name]));
  const otherSide = new Map(
    transactions.filter((t) => t.type === "transfer_in").map((t) => [t.transfer_id, t.account_id]),
  );

  const lines = transactions.filter((t) => t.type !== "transfer_in");
  const days = groupBy(lines, (t) => t.occurred_on);

  function draft(t: Transaction): EntryDraft {
    return {
      ...t,
      kind: t.type === "transfer_out" ? "transfer" : (t.type as "income" | "expense"),
      to_account_id: otherSide.get(t.transfer_id) ?? "",
    };
  }

  // An entry in an archived account or category must still show its own choice while editing.
  function choicesFor(t: Transaction): MoneyChoices {
    const used = [t.account_id, otherSide.get(t.transfer_id)];
    return {
      ...choices,
      accounts: accounts.filter((a) => !a.archived_at || used.includes(a.id)),
      categories: categories.filter((c) => !c.archived_at || c.id === t.category_id),
    };
  }

  return (
    <>
      {days.map(([date, entries]) => (
        <section key={date} aria-label={friendlyDate(date, today)} className="mb-5">
          <h3 className="mb-1.5 px-4 font-medium text-muted-foreground md:px-0">{friendlyDate(date, today)}</h3>
          <ul className="khata">
            {entries.map((t) => {
              const incoming = isIncoming(t.type);
              const transfer = t.type === "transfer_out";
              const Icon = transfer
                ? ArrowRightLeft
                : t.type.startsWith("adjustment")
                  ? Scale
                  : t.type.startsWith("loan")
                    ? HandCoins
                    : incoming
                      ? ArrowDownLeft
                      : ArrowUpRight;
              const account = accountName.get(t.account_id);
              const title = transfer
                ? `${account} থেকে ${accountName.get(otherSide.get(t.transfer_id) ?? "")}`
                : (t.category_id && categoryName.get(t.category_id)) || TYPE_NAMES[t.type];
              const detail = [!transfer && account, t.note].filter(Boolean).join(", ");
              return (
                <li key={t.id}>
                  <Icon aria-hidden className={cn("size-5", incoming ? "text-primary" : "text-muted-foreground")} />
                  <button
                    type="button"
                    onClick={() => setOpened(t)}
                    className="flex h-full w-full items-center justify-between gap-3 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{title}</span>
                      {detail && <span className="block truncate text-sm text-muted-foreground">{detail}</span>}
                    </span>
                    {t.receipt_id && <Paperclip aria-label="Receipt আছে" className="ml-auto size-4 shrink-0 text-muted-foreground" />}
                    <span
                      className={cn("shrink-0 font-medium tabular-nums", incoming && "text-primary")}
                    >
                      {transfer ? "" : incoming ? "+" : "−"}
                      {formatTaka(t.amount_minor)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title={/^(adjustment|loan)/.test(opened.type) ? TYPE_NAMES[opened.type] : "Entry বদলান"}>
            <div className="mt-4">
              {opened.type.startsWith("adjustment") ? (
                <DeleteAdjustment entry={opened} onDone={() => setOpened(undefined)} />
              ) : opened.type.startsWith("loan") ? (
                <div className="space-y-4">
                  <p>
                    {[opened.note, formatTaka(opened.amount_minor), friendlyDate(opened.occurred_on, today)].filter(Boolean).join(", ")}।
                    বদলাতে বা মুছতে দেনা-পাওনার page-এ যান, তাহলে দুই জায়গার হিসাব মিলে থাকবে।
                  </p>
                  <Button asChild className="w-full">
                    <Link href="/loans">দেনা-পাওনা খুলুন</Link>
                  </Button>
                </div>
              ) : (
                <EntryForm
                  choices={choicesFor(opened)}
                  today={today}
                  entry={draft(opened)}
                  onDone={() => setOpened(undefined)}
                />
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function DeleteAdjustment({ entry, onDone }: { entry: Transaction; onDone: () => void }) {
  const { submit, error, pending } = useSubmit(deleteEntry, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  return (
    <div className="space-y-4">
      <p>
        হাতে গোনা টাকার সঙ্গে মেলাতে {formatTaka(entry.amount_minor)}{" "}
        {entry.type === "adjustment_in" ? "যোগ" : "বাদ"} হয়েছিল।
      </p>
      <FormError>{error}</FormError>
      <ConfirmButton
        label="মুছে ফেলুন"
        question="মুছলে balance আগের হিসাবে ফিরবে। মুছবেন?"
        disabled={pending}
        onConfirm={() => submit({ id: entry.id, transfer_id: null })}
      />
    </div>
  );
}
