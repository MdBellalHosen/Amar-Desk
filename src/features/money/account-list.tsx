"use client";

import { Banknote, ChevronRight, CreditCard, Landmark, type LucideIcon, Plus, Smartphone } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { takaInput } from "@/lib/money";
import { adjustBalance, archiveAccount, saveAccount } from "./actions";
import { Amount } from "./amount";
import { type Account, ACCOUNT_TYPES, type AccountType } from "./types";

const ICONS: Record<AccountType, LucideIcon> = {
  cash: Banknote,
  bkash: Smartphone,
  nagad: Smartphone,
  bank: Landmark,
  card: CreditCard,
};

type AccountListProps = { accounts: Account[]; hidden: boolean; today: string };

export function AccountList({ accounts, hidden, today }: AccountListProps) {
  const [opened, setOpened] = useState<Account | "new">();
  const close = () => setOpened(undefined);
  const active = accounts.filter((account) => !account.archived_at);
  const archived = accounts.filter((account) => account.archived_at);

  return (
    <>
      <ul className="khata">
        {active.map((account) => (
          <AccountRow key={account.id} account={account} hidden={hidden} onOpen={() => setOpened(account)} />
        ))}
        <li>
          <Plus aria-hidden className="size-5 text-primary" />
          <button
            type="button"
            onClick={() => setOpened("new")}
            className="h-full w-full text-left font-medium text-primary"
          >
            {accounts.length === 0 ? "প্রথম account যোগ করুন" : "Account যোগ করুন"}
          </button>
        </li>
      </ul>

      {archived.length > 0 && (
        <details className="mt-3 px-4 md:px-0">
          <summary className="min-h-11 content-center text-muted-foreground">Archive করা account</summary>
          <ul className="khata -mx-4 md:mx-0">
            {archived.map((account) => (
              <AccountRow key={account.id} account={account} hidden={hidden} onOpen={() => setOpened(account)} />
            ))}
          </ul>
        </details>
      )}

      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened === "new" ? "নতুন account" : opened.name}>
            <div className="mt-4 space-y-8">
              {opened !== "new" && !opened.archived_at && (
                <AdjustForm account={opened} today={today} onDone={close} />
              )}
              <AccountForm account={opened === "new" ? undefined : opened} onDone={close} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function AccountRow({ account, hidden, onOpen }: { account: Account; hidden: boolean; onOpen: () => void }) {
  const Icon = ICONS[account.type];
  return (
    <li>
      <Icon aria-hidden className="size-5 text-muted-foreground" />
      <button type="button" onClick={onOpen} className="flex h-full w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate">{account.name}</span>
          {account.last4 && <span className="block text-sm text-muted-foreground">শেষ ৪ সংখ্যা {account.last4}</span>}
        </span>
        <Amount minor={account.balance_minor} hidden={hidden} className="font-medium" />
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

function AdjustForm({ account, today, onDone }: { account: Account; today: string; onDone: () => void }) {
  const { submit, error, pending } = useSubmit(adjustBalance, () => {
    toast("Balance মেলানো হয়েছে");
    onDone();
  });
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        submit({
          id: account.id,
          actual: String(new FormData(event.currentTarget).get("actual")),
          occurred_on: today,
        });
      }}
      className="space-y-3"
    >
      <Field label="এখন আসলে কত আছে?" hint="হিসাবের সঙ্গে না মিললে পার্থক্যটা আলাদা entry হবে, ব্যয়ে যাবে না।">
        {(id) => (
          <Input
            id={id}
            name="actual"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={takaInput(account.balance_minor)}
            className="tabular-nums"
          />
        )}
      </Field>
      <FormError>{error}</FormError>
      <Button type="submit" variant="outline" className="w-full" disabled={pending}>
        Balance মেলান
      </Button>
    </form>
  );
}

function AccountForm({ account, onDone }: { account?: Account; onDone: () => void }) {
  const [type, setType] = useState<AccountType>(account?.type ?? "cash");
  const saving = useSubmit(saveAccount, () => {
    toast(account ? "বদল save হয়েছে" : "Account যোগ হয়েছে");
    onDone();
  });
  const archiving = useSubmit(archiveAccount, onDone);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    saving.submit({
      id: account?.id,
      type,
      name: text("name") || ACCOUNT_TYPES[type],
      opening: text("opening"),
      last4: text("last4"),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="ধরন">
          {(id) => (
            <Select id={id} value={type} onChange={(event) => setType(event.target.value as AccountType)}>
              {Object.entries(ACCOUNT_TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="নাম">
          {(id) => (
            <Input
              id={id}
              name="name"
              autoComplete="off"
              maxLength={60}
              placeholder={ACCOUNT_TYPES[type]}
              defaultValue={account?.name}
            />
          )}
        </Field>
      </div>
      <Field label="শুরুর balance" hint="এই app-এ হিসাব শুরুর দিন যত টাকা ছিল।">
        {(id) => (
          <Input
            id={id}
            name="opening"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            defaultValue={account ? takaInput(account.opening_minor) : ""}
            className="tabular-nums"
          />
        )}
      </Field>
      {type !== "cash" && (
        <Field label="শেষ ৪ সংখ্যা" hint="চাইলে দিন। পুরো number রাখা হয় না।">
          {(id) => (
            <Input
              id={id}
              name="last4"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              defaultValue={account?.last4 ?? ""}
              className="tabular-nums"
            />
          )}
        </Field>
      )}
      <FormError>{saving.error ?? archiving.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || archiving.pending}>
        {saving.pending ? "Save হচ্ছে…" : account ? "Save করুন" : "Account যোগ করুন"}
      </Button>
      {account && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={saving.pending || archiving.pending}
          onClick={() => archiving.submit({ id: account.id, archived: !account.archived_at })}
        >
          {account.archived_at ? "Archive থেকে ফিরিয়ে আনুন" : "Archive করুন"}
        </Button>
      )}
    </form>
  );
}
