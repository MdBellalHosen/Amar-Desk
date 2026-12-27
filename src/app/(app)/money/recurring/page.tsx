import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { getAccounts, getCategories, getRecurring } from "@/features/money/queries";
import { RecurringList } from "@/features/money/recurring-list";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Recurring" };

export default async function RecurringPage() {
  await requireAdmin();
  const [recurring, accounts, categories] = await Promise.all([getRecurring(), getAccounts(), getCategories()]);
  const items = recurring.map((item) => ({
    ...item,
    account: accounts.find((account) => account.id === item.account_id)?.name ?? "",
    title:
      item.note ||
      categories.find((category) => category.id === item.category_id)?.name ||
      (item.type === "income" ? "আয়" : "ব্যয়"),
  }));
  return (
    <>
      <PageTitle title="Recurring" back="/money">
        {items.length > 0
          ? "App খুললে সময় হওয়া entry-গুলো নিজে থেকে যোগ হয়।"
          : "বেতন বা বাসাভাড়ার মতো যেগুলো বারবার হয়, + button থেকে যোগ করার সময় “বারবার হবে?” বেছে নিন।"}
      </PageTitle>
      {items.length > 0 && <RecurringList items={items} today={todayInDhaka()} />}
    </>
  );
}
