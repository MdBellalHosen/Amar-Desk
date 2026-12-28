"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { logActivity } from "@/features/activity/log";
import {
  answer,
  CHALLENGE_COOKIE,
  isGoodAnswer,
  LOCK_COOKIE,
  lockCookie,
  lockKey,
  openTheLock,
  readLock,
  safePath,
} from "@/lib/auth/lock";
import { requireAdmin } from "@/lib/auth/session";
import { originOf } from "@/lib/origin";
import type { ActionResult } from "@/lib/query";

const YEAR = 365 * 24 * 3600;

export async function turnOnLock(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = lockKey.safeParse(input);
  if (!parsed.success) return { error: "এই device-এর Face ID চেনা গেল না। আবার চেষ্টা করুন।" };
  const store = await cookies();
  store.set(LOCK_COOKIE, JSON.stringify(parsed.data), lockCookie(YEAR));
  openTheLock(store);
  await logActivity("lock_on");
  revalidatePath("/settings");
  return {};
}

export async function turnOffLock(): Promise<ActionResult> {
  await requireAdmin();
  (await cookies()).delete(LOCK_COOKIE);
  await logActivity("lock_off");
  revalidatePath("/settings");
  return {};
}

/** Checks what the phone signed after the face or finger matched, then lets the app open. */
export async function openLock(input: { answer: unknown; to: string }): Promise<ActionResult> {
  const store = await cookies();
  const lock = readLock(store);
  const challenge = store.get(CHALLENGE_COOKIE)?.value;
  const parsed = answer.safeParse(input.answer);
  if (!lock || !challenge || !parsed.success || !isGoodAnswer(parsed.data, lock, challenge, originOf(await headers()))) {
    return { error: "মেলানো গেল না। আবার চেষ্টা করুন, নাহলে password দিয়ে ঢুকুন।" };
  }
  store.delete(CHALLENGE_COOKIE); // one answer opens it once
  openTheLock(store);
  redirect(safePath(input.to));
}
