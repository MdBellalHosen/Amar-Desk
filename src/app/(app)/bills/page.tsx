import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { AddBill, BillList } from "@/features/bills/bill-list";
import { getBills } from "@/features/bills/queries";
import { getMoneyChoices } from "@/features/money/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Bills" };

export default async function BillsPage() {
  await requireAdmin();
  const [bills, choices] = await Promise.all([getBills(), getMoneyChoices()]);
  const today = todayInDhaka();
  return (
    <>
      <PageTitle title="Bills" back="/more">
        {bills.length > 0
          ? "“দিয়েছি” চাপলে খরচ লেখা হয় আর পরের তারিখ বসে।"
          : "Internet, hosting বা app-এর মতো যেগুলো নিয়মিত দিতে হয়, এখানে রাখুন। শেষ তারিখের আগে মনে করিয়ে দেব।"}
      </PageTitle>
      <div className="mb-5 px-4 md:px-0">
        <AddBill choices={choices} today={today} />
      </div>
      {bills.length > 0 && <BillList bills={bills} choices={choices} today={today} />}
    </>
  );
}
