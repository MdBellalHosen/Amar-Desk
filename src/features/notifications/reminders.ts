import "server-only";
import { createClient } from "@supabase/supabase-js";
import { dueText } from "@/features/bills/types";
import { expiryText } from "@/features/expiry/types";
import { todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { supabaseEnv } from "@/lib/env";
import { type Device, type PushKeys, type PushMessage, sendPush } from "@/lib/push/send";

type Due = {
  id: string;
  source_type: "task" | "bill" | "loan" | "expiry" | "document" | "birthday";
  /** Null for a locked document: the database does not know its name either. */
  title: string | null;
  due_on: string;
};
type Daily = { id: string; tasks_today: number; tasks_late: number; bills_today: number; bills_late: number };
type Job = { keys: PushKeys; devices: (Device & { id: string })[]; daily: Daily | null; due: Due[] };

export function reminderText({ source_type, title, due_on }: Omit<Due, "id">, today: string): Omit<PushMessage, "tag"> {
  switch (source_type) {
    case "task":
      return { title: title ?? "", body: "এখন সময় হয়েছে।", url: "/tasks" };
    case "bill":
      return { title: `Bill: ${title}`, body: `${dueText(due_on, today)}।`, url: "/bills" };
    case "loan":
      return { title: `দেনা-পাওনা: ${title}`, body: `${dueText(due_on, today)}।`, url: "/loans" };
    case "birthday":
      return { title: `জন্মদিন: ${title}`, body: due_on === today ? "আজ শুভেচ্ছা জানাতে ভুলবেন না।" : "গতকাল ছিল।", url: "/contacts" };
    case "expiry":
    case "document":
      return { title: `মেয়াদ: ${title ?? "একটা locked document"}`, body: `${expiryText(due_on, today)}।`, url: "/expiry" };
  }
}

export function dailyText({ tasks_today, tasks_late, bills_today, bills_late }: Omit<Daily, "id">): string {
  const parts = [
    [tasks_today, "টা কাজ আজ"],
    [tasks_late, "টা কাজ আগের দিনের"],
    [bills_today, "টা bill-এর আজ শেষ দিন"],
    [bills_late, "টা bill-এর তারিখ পার"],
  ] as const;
  return `${parts
    .filter(([count]) => count > 0)
    .map(([count, text]) => toBanglaDigits(count) + text)
    .join(", ")}।`;
}

/**
 * Sends what is due. Nobody is signed in here: the database gives the list, and the keys to send it with,
 * only for the secret that its own cron brought along. Null when the secret is wrong.
 */
export async function sendDue(token: string, morning: boolean): Promise<number | null> {
  const env = supabaseEnv();
  if (!env || !/^[0-9a-f]{64}$/.test(token)) return null;
  const supabase = createClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("start_push", { token, morning });
  if (error) throw new Error("Database call failed", { cause: error });
  const job = data as Job | null;
  if (!job) return null;

  const today = todayInDhaka();
  const messages: PushMessage[] = job.due.map((item) => ({ ...reminderText(item, today), tag: item.id }));
  if (job.daily) messages.unshift({ title: "আজকের দিন", body: dailyText(job.daily), url: "/", tag: job.daily.id });

  const failed: string[] = [];
  const gone = new Set<string>();
  for (const message of messages) {
    const outcomes = await Promise.all(job.devices.map((device) => sendPush(job.keys, device, message)));
    job.devices.forEach(({ id }, index) => outcomes[index] === "gone" && gone.add(id));
    if (!outcomes.includes("sent")) failed.push(message.tag);
  }
  if (failed.length > 0 || gone.size > 0) {
    const { error: unfinished } = await supabase.rpc("finish_push", { token, failed, gone: [...gone] });
    if (unfinished) throw new Error("Database call failed", { cause: unfinished });
  }
  return messages.length - failed.length;
}
