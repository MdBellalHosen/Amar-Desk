"use client";

import { Plus, Tag } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { Meter } from "@/components/meter";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { monthName } from "@/lib/dates";
import { formatTaka, takaInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { copyBudgets, deleteBudget, saveBudget } from "./actions";
import { type Budget, budgetText, budgetTone } from "./types";

type Choice = { category_id: string; name: string; limit_minor?: number };
type BudgetListProps = { month: string; budgets: Budget[]; without: Choice[] };

/** One line per category: what is spent, what the limit is, and how it stands in words. */
export function BudgetList({ month, budgets, without }: BudgetListProps) {
  const [opened, setOpened] = useState<Choice>();
  const close = () => setOpened(undefined);
  return (
    <>
      {budgets.length > 0 && (
        <ul className="khata">
          {budgets.map((budget) => {
            const tone = budgetTone(budget);
            return (
              <li key={budget.category_id}>
                <Tag aria-hidden className="size-5 text-muted-foreground" />
                <button type="button" onClick={() => setOpened(budget)} className="w-full text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{budget.name}</span>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      <span className="text-base font-medium text-foreground">{formatTaka(budget.spent_minor)}</span> /{" "}
                      {formatTaka(budget.limit_minor)}
                    </span>
                  </span>
                  <span aria-hidden className="my-1.5 block">
                    <BudgetMeter budget={budget} />
                  </span>
                  <span className={cn("block text-sm", tone === "over" ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {budgetText(budget)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {without.length > 0 && (
        <section aria-labelledby="without" className={cn(budgets.length > 0 && "mt-9")}>
          <h2 id="without" className="mb-2 px-4 text-xl font-semibold md:px-0">
            সীমা নেই যেগুলোর
          </h2>
          <ul className="khata">
            {without.map((category) => (
              <li key={category.category_id}>
                <Plus aria-hidden className="size-5 text-primary" />
                <button
                  type="button"
                  onClick={() => setOpened(category)}
                  aria-label={`${category.name}: মাসের সীমা বসান`}
                  className="h-full w-full text-left"
                >
                  {category.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={`${opened.name}: ${monthName(month)}`}>
            <LimitForm month={month} choice={opened} onDone={close} />
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export const BudgetMeter = ({ budget }: { budget: Budget }) => (
  <Meter
    label={`${budget.name} budget`}
    text={budgetText(budget)}
    value={budget.spent_minor}
    max={budget.limit_minor}
    tone={budgetTone(budget)}
  />
);

function LimitForm({ month, choice, onDone }: { month: string; choice: Choice; onDone: () => void }) {
  const saving = useSubmit(saveBudget, () => {
    toast("সীমা save হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteBudget, () => {
    toast("সীমা তুলে দেওয়া হয়েছে");
    onDone();
  });
  const pending = saving.pending || deleting.pending;
  const { category_id, limit_minor } = choice;
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        saving.submit({ category_id, month, limit: String(new FormData(event.currentTarget).get("limit")) });
      }}
    >
      <Field label="এই মাসে সর্বোচ্চ কত টাকা">
        {(id) => (
          <Input
            id={id}
            name="limit"
            required
            autoFocus={!limit_minor}
            inputMode="decimal"
            autoComplete="off"
            defaultValue={limit_minor ? takaInput(limit_minor) : ""}
            className="h-14 text-2xl font-semibold tabular-nums"
          />
        )}
      </Field>
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {limit_minor && (
        <ConfirmButton
          label="সীমা তুলে দিন"
          question="এই মাসে এই খাতে আর সীমা থাকবে না। খরচের entry থাকবে। তুলে দেবেন?"
          confirm="হ্যাঁ, তুলে দিন"
          disabled={pending}
          onConfirm={() => deleting.submit({ category_id, month })}
        />
      )}
    </form>
  );
}

export function CopyBudgets({ month, from }: { month: string; from: string }) {
  const { submit, error, pending } = useSubmit(copyBudgets, () => toast(`${monthName(from)}-এর budget বসেছে`));
  return (
    <div className="space-y-2">
      <Button className="w-full sm:w-auto" disabled={pending} onClick={() => submit({ month })}>
        {pending ? "বসছে…" : `${monthName(from)}-এর budget এখানেও বসান`}
      </Button>
      <FormError>{error}</FormError>
    </div>
  );
}
