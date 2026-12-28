import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { dueText } from "@/features/bills/types";
import { expiryText } from "@/features/expiry/types";
import { todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { type Device, type PushMessage, sendPush } from "@/lib/push/send";

// The only place that uses SUPABASE_SECRET_KEY (PRD 6.2). That key passes every database rule,
// so these routes read nothing but reminders and the devices to send them to.

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Vercel Cron and the database's cron both send "Authorization: Bearer CRON_SECRET". */
export function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

export function cronClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_SECRET_KEY is missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

async function check<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error("Database call failed", { cause: error });
  return (data ?? []) as T[];
}

/** Sends to every device and forgets the ones that are gone. Returns true if at least one got it. */
async function sendToAll(supabase: SupabaseClient, devices: (Device & { id: string })[], message: PushMessage) {
  const outcomes = await Promise.all(devices.map((device) => sendPush(device, message)));
  const gone = devices.filter((_, i) => outcomes[i] === "gone").map((device) => device.id);
  if (gone.length > 0) await supabase.from("push_subscriptions").delete().in("id", gone);
  return outcomes.includes("sent");
}

const getDevices = (supabase: SupabaseClient) =>
  check<Device & { id: string }>(supabase.from("push_subscriptions").select("id,endpoint,p256dh,auth"));

type Due = {
  id: string;
  source_type: "task" | "bill" | "loan" | "expiry" | "document" | "birthday";
  /** Null for a locked document: the database does not know its name either. */
  title: string | null;
  due_on: string;
};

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

export async function sendReminders(supabase: SupabaseClient): Promise<number> {
  const devices = await getDevices(supabase);
  if (devices.length === 0) return 0;
  const today = todayInDhaka();
  const due = await check<Due>(supabase.rpc("claim_reminders"));
  const failed: string[] = [];
  for (const item of due) {
    if (!(await sendToAll(supabase, devices, { ...reminderText(item, today), tag: item.id }))) failed.push(item.id);
  }
  if (failed.length > 0) await check(supabase.rpc("release_reminders", { ids: failed }));
  return due.length - failed.length;
}

type Daily = { id: string; tasks_today: number; tasks_late: number; bills_today: number; bills_late: number };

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

export async function sendDaily(supabase: SupabaseClient): Promise<boolean> {
  const devices = await getDevices(supabase);
  const [daily] = await check<Daily>(supabase.rpc("claim_daily"));
  if (!daily) return false;
  const sent = await sendToAll(supabase, devices, { title: "আজকের দিন", body: dailyText(daily), url: "/", tag: "daily" });
  if (!sent) await check(supabase.rpc("release_reminders", { ids: [daily.id] }));
  return sent;
}
