import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { getScopes } from "@/features/chat/queries";
import { ScopeSwitches } from "@/features/chat/scope-switches";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "AI কী দেখতে পারবে" };

export default async function AiSettingsPage() {
  await requireAdmin();
  const scopes = await getScopes();
  return (
    <>
      <PageTitle title="AI কী দেখতে পারবে" back="/chat">
        যেটা চালু করবেন, প্রশ্নের দরকারে শুধু সেখানকার তথ্য AI service-এর (Groq) কাছে যাবে। AI নিজে কিছু লিখতে পারে না, আপনি card-এ চাপলে তবেই save হয়।
      </PageTitle>
      <ScopeSwitches scopes={scopes} />
      <p className="mt-5 px-4 text-muted-foreground md:px-0">
        Password Vault, Locked document আর Journal এখানে নেই, কারণ AI এগুলো কখনোই পাবে না।
      </p>
    </>
  );
}
