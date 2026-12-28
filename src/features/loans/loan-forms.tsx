"use client";

import { X } from "lucide-react";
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
import { friendlyDate } from "@/lib/dates";
import { formatTaka, takaInput } from "@/lib/money";
import { deleteLoan, deleteLoanPayment, payLoan, saveLoan } from "./actions";
import { type Direction, type Loan, LOAN_SIDE } from "./types";

const SIDES = (["lent", "borrowed"] as const).map((value) => ({ value, label: LOAN_SIDE[value] }));
type FormProps = { choices: MoneyChoices; today: string; onDone: () => void };
const read = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  return (name: string) => String(form.get(name) ?? "");
};

export function LoanForm({ choices, today, loan, onDone }: FormProps & { loan?: Loan }) {
  const [direction, setDirection] = useState<Direction>(loan?.direction ?? "lent");
  const saving = useSubmit(saveLoan, () => {
    toast(loan ? "বদল save হয়েছে" : "লেখা হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteLoan, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  const pending = saving.pending || deleting.pending;

  function submit(event: FormEvent<HTMLFormElement>) {
    const text = read(event);
    saving.submit({
      id: loan?.id,
      person: text("person"),
      direction,
      amount: text("amount"),
      started_on: text("started_on"),
      due_on: text("due_on"),
      note: text("note"),
      account_id: text("account_id"),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!loan && <Choice legend="কে কাকে দেবে" hideLegend name="direction" options={SIDES} value={direction} onChange={setDirection} />}
      <Field label={direction === "lent" ? "কার কাছে পাব" : "কাকে দেব"}>
        {(id) => (
          <Input id={id} name="person" required maxLength={60} autoComplete="off" autoFocus={!loan} defaultValue={loan?.person} />
        )}
      </Field>
      <Field label="মোট কত টাকা">
        {(id) => (
          <Input
            id={id}
            name="amount"
            required
            inputMode="decimal"
            autoComplete="off"
            defaultValue={loan ? takaInput(loan.amount_minor) : ""}
            className="h-14 text-2xl font-semibold tabular-nums"
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={direction === "lent" ? "কবে দিয়েছি" : "কবে নিয়েছি"}>
          {(id) => <Input id={id} name="started_on" type="date" required defaultValue={loan?.started_on ?? today} />}
        </Field>
        <Field label="ফেরত কবে">
          {(id) => <Input id={id} name="due_on" type="date" defaultValue={loan?.due_on ?? ""} />}
        </Field>
      </div>
      {!loan && (
        <Field
          label={direction === "lent" ? "কোন account থেকে দিয়েছি" : "কোন account-এ নিয়েছি"}
          hint="বেছে নিলে সেই account-এর balance-ও বদলাবে। আয় বা ব্যয়ে ধরা হবে না।"
        >
          {(id) => (
            <AccountSelect id={id} choices={choices} none="আগের লেনদেন, balance বদলাবে না" selected={usualAccount(choices)} />
          )}
        </Field>
      )}
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={loan?.note ?? ""} />}
      </Field>
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {loan && (
        <ConfirmButton
          label="পুরো হিসাব মুছুন"
          question="এই ধার, এর সব শোধ আর Money-র entry-গুলো মুছে যাবে। Balance আগের মতো হবে। মুছবেন?"
          disabled={pending}
          onConfirm={() => deleting.submit({ id: loan.id })}
        />
      )}
    </form>
  );
}

const usualAccount = ({ accounts, lastAccountId }: MoneyChoices) =>
  (accounts.find((account) => account.id === lastAccountId) ?? accounts[0])?.id ?? "";

function AccountSelect({ id, choices, none, selected }: { id: string; choices: MoneyChoices; none: string; selected: string }) {
  return (
    <Select id={id} name="account_id" defaultValue={selected}>
      {choices.accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {account.name}
        </option>
      ))}
      <option value="">{none}</option>
    </Select>
  );
}

/** The whole rest is filled in, and a smaller amount makes it a part payment. */
export function PayLoanForm({ choices, today, loan, onDone }: FormProps & { loan: Loan }) {
  const { submit, error, pending } = useSubmit(payLoan, () => {
    toast("শোধ লেখা হয়েছে");
    onDone();
  });
  const lent = loan.direction === "lent";
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = read(event);
        submit({ id: loan.id, amount: text("amount"), paid_on: text("paid_on"), account_id: text("account_id") });
      }}
    >
      <Field
        label={lent ? "কত ফেরত পেলেন" : "কত ফেরত দিলেন"}
        hint={`বাকি ${formatTaka(loan.left_minor)}। আংশিক হলে কমিয়ে লিখুন।`}
      >
        {(id) => (
          <Input
            id={id}
            name="amount"
            required
            inputMode="decimal"
            autoComplete="off"
            defaultValue={takaInput(loan.left_minor)}
            className="h-14 text-2xl font-semibold tabular-nums"
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={lent ? "কোন account-এ" : "কোন account থেকে"}>
          {(id) => <AccountSelect id={id} choices={choices} none="কোনোটায় নয়" selected={usualAccount(choices)} />}
        </Field>
        <Field label="তারিখ">{(id) => <Input id={id} name="paid_on" type="date" required defaultValue={today} />}</Field>
      </div>
      <FormError>{error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Save হচ্ছে…" : "শোধ লিখুন"}
      </Button>
    </form>
  );
}

export function PaymentHistory({ loan, today }: { loan: Loan; today: string }) {
  const { submit, error, pending } = useSubmit(deleteLoanPayment, () => toast("শোধটা মোছা হয়েছে"));
  const [asking, setAsking] = useState<string>();
  if (loan.payments.length === 0) return null;
  return (
    <section aria-label="কবে কত শোধ" className="mb-5">
      <ul className="divide-y rounded-md border bg-card">
        {loan.payments.map((payment) => (
          <li key={payment.id} className="flex min-h-12 items-center gap-2 pr-1 pl-3">
            <span className="flex-1">
              <span className="font-medium tabular-nums">{formatTaka(payment.amount_minor)}</span>{" "}
              <span className="text-sm text-muted-foreground">{friendlyDate(payment.paid_on, today)}</span>
            </span>
            {asking === payment.id ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={pending}
                onClick={() => submit({ id: payment.id })}
              >
                হ্যাঁ, মুছুন
              </Button>
            ) : (
              <Button
                size="icon"
                variant="ghost"
                aria-label={`${formatTaka(payment.amount_minor)}-র শোধ মুছুন`}
                onClick={() => setAsking(payment.id)}
              >
                <X aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <FormError>{error}</FormError>
    </section>
  );
}
