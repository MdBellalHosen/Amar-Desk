import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { ChatView } from "@/features/chat/chat-view";
import { getScopes, getThreads, getUsedToday } from "@/features/chat/queries";
import { ThreadList } from "@/features/chat/thread-list";
import { aiEnv } from "@/lib/ai/env";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage() {
  await requireAdmin();
  const env = aiEnv();
  if (!env) {
    return (
      <PageTitle title="Chat">
        চালু করতে Groq-এর free API key লাগবে। console.groq.com থেকে key নিয়ে GROQ_API_KEY নামে বসান, তারপর আবার deploy করুন।
        বিস্তারিত README-তে আছে।
      </PageTitle>
    );
  }
  const [scopes, threads, used] = await Promise.all([getScopes(), getThreads(), getUsedToday(env.model)]);
  const today = todayInDhaka();
  return (
    <ChatView thread={null} messages={[]} scopes={scopes} used={used} limit={env.dailyLimit} today={today}>
      {threads.length > 0 && <ThreadList threads={threads} today={today} />}
    </ChatView>
  );
}
