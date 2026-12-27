import "server-only";
import { cache } from "react";
import { todayInDhaka } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { isScope, type Scope } from "./scopes";
import type { ChatMessage, Proposal, Thread } from "./types";

export const getScopes = cache(async (): Promise<Scope[]> => {
  const supabase = await createClient();
  const [settings] = await rows<{ ai_scopes: string[] }>(supabase.from("settings").select("ai_scopes"));
  return (settings?.ai_scopes ?? []).filter(isScope);
});

export async function getThreads(): Promise<Thread[]> {
  const supabase = await createClient();
  return rows<Thread>(
    supabase.from("chat_threads").select("id,title,updated_at").order("updated_at", { ascending: false }).limit(50),
  );
}

export async function getThread(id: string): Promise<Thread | null> {
  const supabase = await createClient();
  const [thread] = await rows<Thread>(supabase.from("chat_threads").select("id,title,updated_at").eq("id", id));
  return thread ?? null;
}

/** The newest `limit` messages, oldest first. */
export async function getMessages(threadId: string, limit: number): Promise<ChatMessage[]> {
  const supabase = await createClient();
  const newest = await rows<Omit<ChatMessage, "proposals">>(
    supabase
      .from("chat_messages")
      .select("id,role,content")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: false })
      .limit(limit),
  );
  if (newest.length === 0) return [];
  const proposals = await rows<Proposal & { message_id: string }>(
    supabase
      .from("chat_proposals")
      .select("id,message_id,payload,status")
      .in("message_id", newest.map((message) => message.id))
      .order("created_at"),
  );
  return newest.reverse().map((message) => ({
    ...message,
    proposals: proposals
      .filter((proposal) => proposal.message_id === message.id)
      .map(({ id, payload, status }) => ({ id, payload, status })),
  }));
}

export async function getUsedToday(model: string): Promise<number> {
  const supabase = await createClient();
  const [usage] = await rows<{ requests: number }>(
    supabase.from("ai_usage").select("requests").eq("date", todayInDhaka()).eq("model", model),
  );
  return usage?.requests ?? 0;
}
