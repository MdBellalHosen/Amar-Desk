import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage() {
  await requireAdmin();
  return <PageTitle title="Chat">নিজের data নিয়ে AI-কে প্রশ্ন করা যাবে Phase 2-তে।</PageTitle>;
}
