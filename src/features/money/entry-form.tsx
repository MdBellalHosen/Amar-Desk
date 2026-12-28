"use client";

import { Paperclip } from "lucide-react";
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
import { saveReceipt } from "@/features/documents/receipt";
import { takaInput } from "@/lib/money";
import { REPEATS } from "@/features/tasks/types";
import { deleteEntry, type EntryInput, type RecurringInput, saveEntry, saveRecurring } from "./actions";
import type { MoneyChoices } from "./types";

type Kind = "expense" | "income" | "transfer";

export type EntryDraft = {
  id: string;
  kind: Kind;
  amount_minor: number;
  account_id: string;
  to_account_id: string;
  category_id: string | null;
  transfer_id: string | null;
  occurred_on: string;
  note: string | null;
  receipt_id: string | null;
};

type EntryFormProps = { choices: MoneyChoices; today: string; entry?: EntryDraft; onDone: () => void };

const KINDS = [
  { value: "expense", label: "ব্যয়" },
  { value: "income", label: "আয়" },
  { value: "transfer", label: "Transfer" },
] as const;

export function EntryForm({ choices, today, entry, onDone }: EntryFormProps) {
  const { accounts, categories, lastAccountId } = choices;
  const [kind, setKind] = useState<Kind>(entry?.kind ?? "expense");
  const [category, setCategory] = useState(entry?.category_id ?? "");
  const [receipt, setReceipt] = useState<File>();
  const [repeat, setRepeat] = useState<RecurringInput["repeat_rule"] | "">("");
  const saving = useSubmit(
    async (input: EntryInput) => {
      if (repeat && input.kind !== "transfer") {
        const { kind, amount, account_id, category_id, occurred_on, note } = input;
        return saveRecurring({ kind, amount, account_id, category_id, occurred_on, note, repeat_rule: repeat });
      }
      if (!receipt || input.kind === "transfer") return saveEntry(input);
      const saved = await saveReceipt(receipt, input.occurred_on);
      return "error" in saved ? saved : saveEntry({ ...input, receipt_id: saved.id });
    },
    ({ notice }) => {
      toast(notice ?? (entry ? "বদল save হয়েছে" : "যোগ হয়েছে"));
      onDone();
    },
  );
  const deleting = useSubmit(deleteEntry, () => {
    toast("মোছা হয়েছে");
    onDone();
  });

  const firstAccount = accounts.some((a) => a.id === lastAccountId) ? lastAccountId! : accounts[0].id;
  // A transfer is two saved rows, so an old entry cannot turn into one or back.
  const kinds = KINDS.filter(({ value }) =>
    entry ? (value === "transfer") === (entry.kind === "transfer") : value !== "transfer" || accounts.length > 1,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const shared = {
      amount: text("amount"),
      account_id: text("account_id"),
      occurred_on: text("occurred_on"),
      note: text("note"),
    };
    if (kind === "transfer") {
      saving.submit({
        ...shared,
        kind,
        to_account_id: text("to_account_id"),
        transfer_id: entry?.transfer_id ?? undefined,
      });
    } else {
      saving.submit({ ...shared, kind, category_id: category, id: entry?.id });
    }
  }

  const accountOptions = accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name}
      {account.last4 ? ` (${account.last4})` : ""}
    </option>
  ));

  return (
    <form onSubmit={submit} className="space-y-4">
      {kinds.length > 1 && (
        <Choice
          legend="ধরন"
          hideLegend
          name="kind"
          options={kinds}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setCategory("");
          }}
        />
      )}
      <Field label="কত টাকা">
        {(id) => (
          <Input
            id={id}
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!entry}
            required
            defaultValue={entry ? takaInput(entry.amount_minor) : ""}
            className="h-14 text-2xl font-semibold tabular-nums"
          />
        )}
      </Field>
      {kind !== "transfer" && (
        <Choice
          legend="Category"
          name="category"
          layout="wrap"
          options={categories
            .filter((item) => item.kind === kind)
            .map((item) => ({ value: item.id, label: item.name }))}
          value={category}
          onChange={setCategory}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={kind === "transfer" ? "যেখান থেকে" : "Account"}>
          {(id) => (
            <Select id={id} name="account_id" defaultValue={entry?.account_id ?? firstAccount}>
              {accountOptions}
            </Select>
          )}
        </Field>
        {kind === "transfer" ? (
          <Field label="যেখানে">
            {(id) => (
              <Select
                id={id}
                name="to_account_id"
                defaultValue={entry?.to_account_id ?? accounts.find((a) => a.id !== firstAccount)?.id}
              >
                {accountOptions}
              </Select>
            )}
          </Field>
        ) : (
          <DateField today={today} value={entry?.occurred_on} />
        )}
      </div>
      {kind === "transfer" && <DateField today={today} value={entry?.occurred_on} />}
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={entry?.note ?? ""} />}
      </Field>
      {!entry && kind !== "transfer" && (
        <Field
          label="বারবার হবে?"
          hint={repeat ? "ওই তারিখে নিজে থেকেই যোগ হবে। থামাতে Money → Recurring।" : undefined}
        >
          {(id) => (
            <Select id={id} value={repeat} onChange={(event) => setRepeat(event.target.value as typeof repeat)}>
              <option value="">না, একবারই</option>
              {Object.entries(REPEATS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {kind !== "transfer" && !repeat && (
        <div className="flex flex-wrap items-center gap-x-4">
          <label className="relative -ml-3 inline-flex min-h-11 max-w-full items-center gap-2 rounded-md px-3 font-medium text-primary has-focus-visible:outline-2">
            <Paperclip aria-hidden className="size-5 shrink-0" />
            <span className="truncate">
              {receipt ? receipt.name : entry?.receipt_id ? "Receipt বদলান" : "Receipt-এর ছবি দিন"}
            </span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.heic,.heif,.pdf"
              onChange={(event) => setReceipt(event.target.files?.[0])}
              className="sr-only"
            />
          </label>
          {entry?.receipt_id && !receipt && (
            <Link href={`/documents/${entry.receipt_id}`} className="inline-flex min-h-11 items-center font-medium text-primary">
              Receipt দেখুন
            </Link>
          )}
        </div>
      )}
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || deleting.pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {entry && (
        <ConfirmButton
          label="মুছে ফেলুন"
          question={entry.transfer_id ? "Transfer-এর দুই দিকই মুছে যাবে। মুছবেন?" : "এই entry মুছবেন?"}
          disabled={saving.pending || deleting.pending}
          onConfirm={() => deleting.submit({ id: entry.id, transfer_id: entry.transfer_id })}
        />
      )}
    </form>
  );
}

function DateField({ today, value }: { today: string; value?: string }) {
  return (
    <Field label="তারিখ">
      {(id) => <Input id={id} name="occurred_on" type="date" required defaultValue={value ?? today} />}
    </Field>
  );
}
