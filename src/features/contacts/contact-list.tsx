"use client";

import { Cake, Phone, UserRound } from "lucide-react";
import { useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Field } from "@/components/field";
import { FormButtons, formText } from "@/components/form-parts";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { addDays, MONTH_NAMES } from "@/lib/dates";
import { matches, searchable } from "@/lib/tags";
import { deleteContact, saveContact } from "./actions";
import { birthdayText, type Contact, nextBirthday, telLink } from "./types";

type ContactListProps = { contacts: Contact[]; today: string };

export function ContactBook({ contacts, today }: ContactListProps) {
  const [query, setQuery] = useState("");
  const shown = contacts.filter((contact) => matches(searchable(contact.name, contact.phone, contact.relation, contact.note), query));
  return (
    <>
      <div className="mb-4 px-4 md:px-0">
        <Input
          type="search"
          aria-label="Contact খুঁজুন"
          placeholder="নাম, ফোন বা সম্পর্ক"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.length > 0 ? (
        <ContactList contacts={shown} today={today} />
      ) : (
        <p className="px-4 text-muted-foreground md:px-0">মেলেনি।</p>
      )}
    </>
  );
}

/** A row opens the person. The round button calls. */
export function ContactList({ contacts, today }: ContactListProps) {
  const [opened, setOpened] = useState<Contact>();
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {contacts.map((contact) => {
          const next = nextBirthday(contact, today);
          const Icon = next !== null && next <= addDays(today, 7) ? Cake : UserRound;
          const detail = [contact.relation, birthdayText(contact, today)].filter(Boolean).join(", ");
          return (
            <li key={contact.id}>
              <Icon aria-hidden className="size-5 text-primary" />
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setOpened(contact)} className="min-h-11 min-w-0 flex-1 text-left">
                  <span className="block truncate">{contact.name}</span>
                  {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
                </button>
                {contact.phone && (
                  <Button asChild size="icon" variant="outline" className="rounded-full">
                    <a href={telLink(contact.phone)} aria-label={`${contact.name}-কে call করুন`}>
                      <Phone aria-hidden />
                    </a>
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.name}>
            <div className="mt-4">
              <ContactForm contact={opened} onDone={close} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export const AddContact = () => (
  <AddSheet label="Contact যোগ করুন" title="নতুন contact">
    {(close) => <ContactForm onDone={close} />}
  </AddSheet>
);

function ContactForm({ contact, onDone }: { contact?: Contact; onDone: () => void }) {
  const saving = useSubmit(saveContact, () => {
    toast(contact ? "বদল save হয়েছে" : "Contact যোগ হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteContact, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        saving.submit({
          id: contact?.id,
          name: text("name"),
          phone: text("phone"),
          relation: text("relation"),
          birth_day: text("birth_day"),
          birth_month: text("birth_month"),
          birth_year: text("birth_year"),
          note: text("note"),
        });
      }}
    >
      <Field label="নাম">
        {(id) => <Input id={id} name="name" required maxLength={80} autoComplete="off" autoFocus={!contact} defaultValue={contact?.name} />}
      </Field>
      <Field label="ফোন">
        {(id) => <Input id={id} name="phone" type="tel" maxLength={30} autoComplete="off" defaultValue={contact?.phone ?? ""} />}
      </Field>
      <Field label="সম্পর্ক">
        {(id) => (
          <Input id={id} name="relation" maxLength={40} autoComplete="off" defaultValue={contact?.relation ?? ""} placeholder="যেমন বন্ধু বা client" />
        )}
      </Field>
      <fieldset>
        <legend className="mb-1.5 font-medium">জন্মদিন</legend>
        <div className="grid grid-cols-[1fr_1.5fr_1.2fr] gap-2">
          <Input name="birth_day" aria-label="তারিখ" placeholder="তারিখ" inputMode="numeric" maxLength={2} autoComplete="off" defaultValue={contact?.birth_day ?? ""} />
          <Select name="birth_month" aria-label="মাস" defaultValue={contact?.birth_month ?? ""}>
            <option value="">মাস</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </Select>
          <Input name="birth_year" aria-label="বছর" placeholder="বছর" inputMode="numeric" maxLength={4} autoComplete="off" defaultValue={contact?.birth_year ?? ""} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">বছর না জানলে খালি রাখুন। জন্মদিনে সকাল ৯টায় মনে করাব, notification চালু থাকলে।</p>
      </fieldset>
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={contact?.note ?? ""} />}
      </Field>
      <FormButtons
        saving={saving}
        remove={
          contact && {
            ...deleting,
            label: "Contact মুছুন",
            question: "এই contact মুছে যাবে। মুছবেন?",
            onConfirm: () => deleting.submit({ id: contact.id }),
          }
        }
      />
    </form>
  );
}
