import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Money" };

export default async function MoneyPage() {
  await requireAdmin();
  return <PageTitle title="Money">Account, আয়, ব্যয় আর chart এখানে আসবে Phase 1-এ।</PageTitle>;
}
