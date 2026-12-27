"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useSubmit } from "@/components/use-submit";
import type { MoneyChoices } from "@/features/money/types";
import { takaInput } from "@/lib/money";
import { type BillInput, deleteBill, payBill, saveBill, unpayBill } from "./actions";
import { type Bill, CYCLES, type Cycle, REMIND_CHOICES } from "./types";

type FormProps = { choices: MoneyChoices; today: string; onDone: () => void };
const read = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  return (name: string) => String(form.get(name) ?? "");
};

export function BillForm({ choices, today, bill, onDone }: FormProps & { bill?: Bill }) {
  const [cycle, setCycle] = useState<Cycle>(bill?.cycle ?? "monthly");
  const saving = useSubmit(saveBill, () => {
    toast(bill ? "বদল save হয়েছে" : "Bill যোগ হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteBill, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  const expenses = choices.categories.filter((category) => category.kind === "expense");
  const usual = expenses.find((category) => /bill/i.test(category.name))?.id ?? "";

  function submit(event: FormEvent<HTMLFormElement>) {
    const text = read(event);
    saving.submit({
      id: bill?.id,
      name: text("name"),
      amount: text("amount"),
      cycle,
      next_due_on: text("next_due_on"),
      account_id: text("account_id"),
      category_id: text("category_id"),
      remind_days: text("remind_days") as BillInput["remind_days"],
      note: text("note"),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="কিসের bill">
        {(id) => (
          <Input id={id} name="name" required maxLength={80} autoComplete="off" autoFocus={!bill} defaultValue={bill?.name} placeholder="যেমন Internet" />
        )}
      </Field>
      <Choice legend="কত দিন পরপর" name="cycle" options={CYCLES} value={cycle} onChange={setCycle} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="কত টাকা">
          {(id) => (
            <Input id={id} name="amount" required inputMode="decimal" autoComplete="off" defaultValue={bill ? takaInput(bill.amount_minor) : ""} />
          )}
        </Field>
        <Field label="পরের শেষ তারিখ">
          {(id) => <Input id={id} name="next_due_on" type="date" required defaultValue={bill?.next_due_on ?? today} />}
        </Field>
        <Field label="Account">
          {(id) => (
            <Select id={id} name="account_id" defaultValue={bill?.account_id ?? ""}>
              <option value="">পরে বাছব</option>
              {choices.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} name="category_id" defaultValue={bill ? (bill.category_id ?? "") : usual}>
              <option value="">নেই</option>
              {expenses.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="কখন মনে করাব" hint="সকাল ৯টায়, notification চালু থাকলে।">
        {(id) => (
          <Select id={id} name="remind_days" defaultValue={bill ? String(bill.remind_days ?? "") : "1"}>
            {REMIND_CHOICES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={bill?.note ?? ""} />}
      </Field>
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || deleting.pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {bill && (
        <ConfirmButton
          label="Bill মুছুন"
          question="এই bill আর মনে করানো হবে না। আগে দেওয়া টাকার entry থাকবে। মুছবেন?"
          disabled={saving.pending || deleting.pending}
          onConfirm={() => deleting.submit({ id: bill.id })}
        />
      )}
    </form>
  );
}

/** "Paid": one tap when nothing changed, and the amount can be corrected first. */
export function PayForm({ choices, today, bill, onDone }: FormProps & { bill: Bill }) {
  const { accounts, lastAccountId } = choices;
  const { submit, error, pending } = useSubmit(payBill, () => {
    toast(`${bill.name} দেওয়া হয়েছে`, () => {
      void unpayBill({ id: bill.id, due: bill.next_due_on }).then((result) => result.error && toast(result.error));
    });
    onDone();
  });
  if (accounts.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">টাকা কোথা থেকে গেল লিখতে আগে একটা account লাগবে, যেমন Cash বা bKash।</p>
        <Button asChild className="w-full">
          <Link href="/money">Account যোগ করুন</Link>
        </Button>
      </div>
    );
  }
  const first = [bill.account_id, lastAccountId].find((id) => accounts.some((account) => account.id === id)) ?? accounts[0].id;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = read(event);
        submit({ id: bill.id, due: bill.next_due_on, amount: text("amount"), account_id: text("account_id"), paid_on: text("paid_on") });
      }}
    >
      <Field label="কত টাকা দিলেন">
        {(id) => (
          <Input
            id={id}
            name="amount"
            required
            inputMode="decimal"
            autoComplete="off"
            defaultValue={takaInput(bill.amount_minor)}
            className="h-14 text-2xl font-semibold tabular-nums"
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Account">
          {(id) => (
            <Select id={id} name="account_id" defaultValue={first}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="তারিখ">
          {(id) => <Input id={id} name="paid_on" type="date" required defaultValue={today} />}
        </Field>
      </div>
      <FormError>{error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Save হচ্ছে…" : "দেওয়া হয়েছে"}
      </Button>
    </form>
  );
}
