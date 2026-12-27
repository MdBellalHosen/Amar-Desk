"use client";

import { Repeat } from "lucide-react";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { REPEATS } from "@/features/tasks/types";
import { friendlyDate } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { stopRecurring } from "./actions";
import type { Recurring } from "./types";

type Item = Recurring & { title: string; account: string };

export function RecurringList({ items, today }: { items: Item[]; today: string }) {
  const [opened, setOpened] = useState<Item>();
  const { submit, error, pending } = useSubmit(stopRecurring, () => {
    toast("আর যোগ হবে না");
    setOpened(undefined);
  });
  return (
    <>
      <ul className="khata">
        {items.map((item) => (
          <li key={item.id}>
            <Repeat aria-hidden className="size-5 text-primary" />
            <button type="button" onClick={() => setOpened(item)} className="flex items-center gap-3 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {REPEATS[item.repeat_rule]}, {item.account}, পরেরটা {friendlyDate(item.next_on, today)}
                </span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {item.type === "income" ? "+" : "−"}
                {formatTaka(item.amount_minor)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title={opened.title}>
            <div className="mt-4 space-y-3">
              <p className="text-muted-foreground">
                পরিমাণ বা তারিখ বদলাতে হলে এটা থামিয়ে + button থেকে নতুন করে দিন। আগের entry-গুলো থাকবে।
              </p>
              <FormError>{error}</FormError>
              <ConfirmButton
                label="থামিয়ে দিন"
                question="এটা আর নিজে থেকে যোগ হবে না। থামাবেন?"
                confirm="হ্যাঁ, থামান"
                disabled={pending}
                onConfirm={() => submit({ id: opened.id })}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
