import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { getExpiringDocuments } from "@/features/documents/queries";
import { AddExpiry, ExpiryList } from "@/features/expiry/expiry-list";
import { getExpiries } from "@/features/expiry/queries";
import { requireAdmin } from "@/lib/auth/session";
import { addDays, todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "মেয়াদ" };

export default async function ExpiryPage() {
  await requireAdmin();
  const today = todayInDhaka();
  const [expiries, documents] = await Promise.all([getExpiries(), getExpiringDocuments()]);
  const soon = addDays(today, 30);
  const sections = [
    { title: "শেষ হয়ে গেছে", holds: (date: string) => date < today },
    { title: "৩০ দিনের মধ্যে", holds: (date: string) => date >= today && date <= soon },
    { title: "পরে", holds: (date: string) => date > soon },
  ]
    .map(({ title, holds }) => ({
      title,
      expiries: expiries.filter((expiry) => holds(expiry.expires_on)),
      documents: documents.filter((row) => holds(row.expires_on!)),
    }))
    .filter((section) => section.expiries.length + section.documents.length > 0);

  return (
    <>
      <PageTitle title="মেয়াদ" back="/more">
        {sections.length === 0 && "Domain, warranty বা licence-এর শেষ তারিখ রাখুন। শেষ হওয়ার ৩০, ৭ ও ১ দিন আগে মনে করিয়ে দেব।"}
      </PageTitle>
      <div className="mb-7 px-4 md:px-0">
        <AddExpiry today={today} />
        <p className="mt-3 text-sm text-muted-foreground">
          Passport বা NID-র ছবি থাকলে{" "}
          <Link href="/documents" className="font-medium text-primary underline underline-offset-4">
            Documents
          </Link>
          -এ রেখে সেখানেই মেয়াদ দিন, এখানে নিজে থেকে আসবে।
        </p>
      </div>
      <div className="space-y-9">
        {sections.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h2 className="mb-2 px-4 text-xl font-semibold md:px-0">{section.title}</h2>
            <ExpiryList expiries={section.expiries} documents={section.documents} today={today} />
          </section>
        ))}
      </div>
    </>
  );
}
