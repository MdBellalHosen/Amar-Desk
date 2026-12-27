import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ChatView } from "@/features/chat/chat-view";
import { getMessages, getScopes, getThread, getUsedToday } from "@/features/chat/queries";
import { aiEnv } from "@/lib/ai/env";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Chat" };

const SHOWN = 100;

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const env = aiEnv();
  if (!env) redirect("/chat");
  const { id } = await params;
  const thread = z.uuid().safeParse(id).success ? await getThread(id) : null;
  if (!thread) notFound();
  const [messages, scopes, used] = await Promise.all([getMessages(id, SHOWN), getScopes(), getUsedToday(env.model)]);
  return <ChatView thread={id} messages={messages} scopes={scopes} used={used} limit={env.dailyLimit} today={todayInDhaka()} />;
}
