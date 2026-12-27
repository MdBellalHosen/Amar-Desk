"use server";

import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { requireAdmin } from "@/lib/auth/session";
import { masterKeySchema, recoveryKeySchema } from "@/lib/crypto/wrapped-key-schema";
import type { ActionResult } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { getWaitingFiles } from "./queries";

/** Called when the finished file is really saved or shared, not when it is made. */
export async function backupSaved(input: { withFiles: boolean }) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("settings").upsert({ last_backup_at: new Date().toISOString() }, { onConflict: "user_id" });
  await logActivity("backup_saved", input.withFiles ? "file সহ" : "file ছাড়া");
  revalidatePath("/", "layout");
}

const LARGEST_JSON = 150 * 1024 * 1024;

/** The browser has already opened the backup. The database accepts it only if it is empty itself. */
export async function restoreDatabase(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const file = form.get("data");
  const keys = z
    .object({ master: masterKeySchema, recovery: recoveryKeySchema })
    .safeParse(JSON.parse(String(form.get("keys"))));
  if (!(file instanceof Blob) || !keys.success) return { error: "Backup-এর ভেতরের তথ্য ঠিক নেই।" };

  const json = await promisify(gunzip)(Buffer.from(await file.arrayBuffer()), { maxOutputLength: LARGEST_JSON });
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_data", {
    data: JSON.parse(json.toString("utf8")),
    master_key: keys.data.master,
    recovery_key: keys.data.recovery,
  });
  if (error?.message.includes("not empty")) {
    return { error: "এই account-এ আগে থেকেই data আছে, তাই কিছু লেখা হয়নি।" };
  }
  if (error) return { error: "ফেরানো যায়নি, আর কিছু বদলায়ওনি। আবার চেষ্টা করুন।" };
  await logActivity("backup_restored");
  revalidatePath("/", "layout");
  return {};
}

export async function waitingFiles(): Promise<string[]> {
  await requireAdmin();
  return getWaitingFiles();
}
