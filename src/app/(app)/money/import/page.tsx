import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageTitle } from "@/components/page-title";
import { ImportForm } from "@/features/money/import-form";
import { getMoneyChoices } from "@/features/money/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "CSV import" };

export default async function ImportPage() {
  await requireAdmin();
  const choices = await getMoneyChoices();
  if (choices.accounts.length === 0) redirect("/money");
  return (
    <>
      <PageTitle title="CSV থেকে আনুন" back="/money">
        Bank statement বা অন্য app-এর CSV দিন। একই file দুইবার দিলেও entry দুইবার হবে না।
      </PageTitle>
      <ImportForm choices={choices} today={todayInDhaka()} />
    </>
  );
}
