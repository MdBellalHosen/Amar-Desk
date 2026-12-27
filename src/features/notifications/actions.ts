"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { deviceName } from "@/features/activity/device";
import { requireAdmin } from "@/lib/auth/session";
import { isPushService } from "@/lib/push/hosts";
import { type Device, sendPush } from "@/lib/push/send";
import { type ActionResult, rows, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const subscription = z.object({
  endpoint: z.string().max(1000).refine(isPushService),
  keys: z.object({ p256dh: z.string().min(80).max(100), auth: z.string().min(20).max(30) }),
});

/** `subscription` is what the browser's PushSubscription.toJSON() gives. */
export async function saveDevice(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return { error: "এই browser-এর notification ঠিকানা চেনা গেল না।" };
  const { endpoint, keys } = parsed.data;
  const supabase = await createClient();
  const device = deviceName((await headers()).get("user-agent") ?? "");
  const { error } = await supabase
    .from("push_subscriptions")
    .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, device }, { onConflict: "endpoint" });
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/settings");
  return {};
}

export async function removeDevice(input: { endpoint: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", z.string().parse(input.endpoint));
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/settings");
  return {};
}

/** Goes to this device only, so "did it work?" has one clear answer. */
export async function sendTest(input: { endpoint: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const [device] = await rows<Device>(
    supabase.from("push_subscriptions").select("endpoint,p256dh,auth").eq("endpoint", z.string().parse(input.endpoint)),
  );
  if (!device) return { error: "এই device-এর নাম তালিকায় নেই। বন্ধ করে আবার চালু করুন।" };
  const outcome = await sendPush(device, {
    title: "Amar Desk",
    body: "Notification কাজ করছে।",
    url: "/settings",
    tag: "test",
  });
  if (outcome === "sent") return {};
  if (outcome === "gone") {
    await supabase.from("push_subscriptions").delete().eq("endpoint", device.endpoint);
    revalidatePath("/settings");
    return { error: "এই device আর notification নিচ্ছে না। আবার চালু করুন।" };
  }
  return { error: "পাঠানো গেল না। VAPID key-গুলো ঠিক আছে কি না দেখুন।" };
}
