"use client";

import { CalendarClock, ChevronRight, FileText, Globe, IdCard, type LucideIcon, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { CATEGORIES, type DocumentRow } from "@/features/documents/types";
import { useNames } from "@/features/documents/use-names";
import { addDays } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { deleteExpiry, saveExpiry } from "./actions";
import { type Expiry, EXPIRY_KINDS, type ExpiryKind, expiryText } from "./types";

const ICONS: Record<ExpiryKind, LucideIcon> = {
  id: IdCard,
  licence: IdCard,
  domain: Globe,
  warranty: ShieldCheck,
  other: CalendarClock,
};
const KINDS = Object.entries(EXPIRY_KINDS).map(([value, label]) => ({ value: value as ExpiryKind, label }));

type ExpiryListProps = { expiries: Expiry[]; documents: DocumentRow[]; today: string };

/** Things with an end date, and documents with one, together by date. A document is changed on its own page. */
export function ExpiryList({ expiries, documents, today }: ExpiryListProps) {
  const [opened, setOpened] = useState<Expiry>();
  const close = () => setOpened(undefined);
  const lines = [
    ...expiries.map((expiry) => ({
      id: expiry.id,
      date: expiry.expires_on,
      Icon: ICONS[expiry.kind],
      title: expiry.title,
      kind: EXPIRY_KINDS[expiry.kind] as string,
      expiry,
    })),
    ...useNames(documents).map(({ row, meta }) => ({
      id: row.id,
      date: row.expires_on!,
      Icon: FileText,
      title: meta?.title ?? "Locked document",
      kind: CATEGORIES[row.category] as string,
      expiry: undefined,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <ul className="khata">
        {lines.map(({ id, date, Icon, title, kind, expiry }) => {
          const words = (
            <span className="min-w-0">
              <span className="block truncate">{title}</span>
              <span className="block text-sm text-muted-foreground">
                <span className={cn(date <= addDays(today, 7) && "text-destructive")}>{expiryText(date, today)}</span>, {kind}
              </span>
            </span>
          );
          return (
            <li key={id}>
              <Icon aria-hidden className="size-5 text-primary" />
              {expiry ? (
                <button type="button" onClick={() => setOpened(expiry)} className="h-full w-full text-left">
                  {words}
                </button>
              ) : (
                <Link href={`/documents/${id}`} className="flex items-center justify-between gap-3">
                  {words}
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.title}>
            <ExpiryForm expiry={opened} today={today} onDone={close} />
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export function AddExpiry({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> মেয়াদ যোগ করুন
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="নতুন মেয়াদ">
          <ExpiryForm today={today} onDone={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

function ExpiryForm({ expiry, today, onDone }: { expiry?: Expiry; today: string; onDone: () => void }) {
  const [kind, setKind] = useState<ExpiryKind>(expiry?.kind ?? "domain");
  const saving = useSubmit(saveExpiry, () => {
    toast(expiry ? "বদল save হয়েছে" : "মেয়াদ যোগ হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteExpiry, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  const pending = saving.pending || deleting.pending;
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        saving.submit({ id: expiry?.id, title: text("title"), kind, expires_on: text("expires_on"), note: text("note") });
      }}
    >
      <Field label="কিসের মেয়াদ">
        {(id) => (
          <Input
            id={id}
            name="title"
            required
            maxLength={100}
            autoComplete="off"
            autoFocus={!expiry}
            defaultValue={expiry?.title}
            placeholder="যেমন Laptop-এর warranty"
          />
        )}
      </Field>
      <Choice legend="ধরন" name="kind" layout="wrap" options={KINDS} value={kind} onChange={setKind} />
      <Field label="শেষ তারিখ" hint="৩০, ৭ ও ১ দিন আগে সকাল ৯টায় মনে করাব, notification চালু থাকলে।">
        {(id) => <Input id={id} name="expires_on" type="date" required defaultValue={expiry?.expires_on ?? addDays(today, 365)} />}
      </Field>
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={expiry?.note ?? ""} />}
      </Field>
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {expiry && (
        <ConfirmButton
          label="মুছে ফেলুন"
          question="এটা আর মনে করানো হবে না। মুছবেন?"
          disabled={pending}
          onConfirm={() => deleting.submit({ id: expiry.id })}
        />
      )}
    </form>
  );
}
