import "server-only";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { deviceName } from "./device";

export const ACTIVITIES = {
  login: "Login",
  setup_finished: "Setup শেষ",
  login_password_changed: "Login password বদল",
  authenticator_added: "Authenticator যোগ",
  authenticator_removed: "Authenticator বাদ",
  others_signed_out: "অন্য device থেকে logout",
  lock_on: "Face ID lock চালু",
  lock_off: "Face ID lock বন্ধ",
  vault_opened: "Vault খোলা",
  master_password_changed: "Master password বদল",
  passkey_added: "Vault-এ Face ID চালু",
  passkey_removed: "Vault-এর Face ID বাদ",
  vault_item_deleted: "Vault থেকে password মোছা",
  journal_entry_deleted: "Journal-এর লেখা মোছা",
  document_deleted: "Document স্থায়ীভাবে মোছা",
  backup_saved: "Backup নামানো",
  backup_restored: "Backup থেকে ফেরানো",
  csv_exported: "CSV নামানো",
  csv_imported: "CSV থেকে entry আনা",
  ai_access_changed: "AI কী দেখতে পারে তা বদল",
} as const;
export type Activity = keyof typeof ACTIVITIES;

/**
 * Adds one line to the Activity Log. `entity` is for harmless facts such as a count.
 * Never put a name, a title or any secret in it. A failure here never stops the action itself.
 */
export async function logActivity(action: Activity, entity?: string) {
  try {
    const supabase = await createClient();
    const device = deviceName((await headers()).get("user-agent") ?? "");
    await supabase.from("activity_log").insert({ action, entity: entity ?? null, device });
  } catch {
    // The log is a help for the Admin, not a lock.
  }
}
