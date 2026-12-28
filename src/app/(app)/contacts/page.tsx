import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddContact, ContactBook } from "@/features/contacts/contact-list";
import { getContacts } from "@/features/contacts/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Contacts" };

export default async function ContactsPage() {
  await requireAdmin();
  const contacts = await getContacts();
  return (
    <>
      <PageTitle title="Contacts" back="/more">
        {contacts.length === 0 && "দরকারি মানুষের নাম, ফোন আর জন্মদিন রাখুন। এক চাপে call করা যাবে।"}
      </PageTitle>
      <div className="mb-4 px-4 md:px-0">
        <AddContact />
      </div>
      {contacts.length > 0 && <ContactBook contacts={contacts} today={todayInDhaka()} />}
    </>
  );
}
