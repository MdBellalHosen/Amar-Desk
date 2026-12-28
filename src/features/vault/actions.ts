"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { requireAdmin } from "@/lib/auth/session";
import { masterKeySchema, passkeyKeySchema, sealedTextSchema } from "@/lib/crypto/wrapped-key-schema";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

// This file only ever sees ciphertext.

const itemInput = sealedTextSchema(100_000).extend({ id: z.uuid(), version: z.int().min(1) });

export async function saveVaultItem(input: z.input<typeof itemInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = itemInput.safeParse(input);
  if (!parsed.success) return { error: "লেখাগুলো অনেক বড়। Note ছোট করে আবার চেষ্টা করুন।" };
  const { id, version, ...sealed } = parsed.data;
  const supabase = await createClient();

  if (version === 1) {
    const { error } = await supabase.from("vault_items").insert({ id, version, ...sealed });
    if (error) return { error: SAVE_FAILED };
  } else {
    // Only over the version this device had open, so two devices never overwrite each other silently.
    const { data, error } = await supabase
      .from("vault_items")
      .update({ version, ...sealed })
      .eq("id", id)
      .eq("version", version - 1)
      .select("id");
    if (error) return { error: SAVE_FAILED };
    if (data.length === 0) {
      return { error: "এটা অন্য device-এ বদলে গেছে। Page refresh করে আবার বদলান।" };
    }
  }
  revalidatePath("/vault");
  return {};
}

export async function deleteVaultItem(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("vault_items").delete().eq("id", z.uuid().parse(input.id));
  if (error) return { error: "মোছা যায়নি। আবার চেষ্টা করুন।" };
  await logActivity("vault_item_deleted");
  revalidatePath("/vault");
  return {};
}

/** One row changes, in one statement. The recovery key keeps working whatever happens here. */
export async function replaceMasterKey(input: z.input<typeof masterKeySchema>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = masterKeySchema.safeParse(input);
  if (!parsed.success) return { error: SAVE_FAILED };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vault_keys")
    .update(parsed.data)
    .eq("type", "master")
    .select("id");
  if (error || data.length !== 1) return { error: SAVE_FAILED };
  await logActivity("master_password_changed");
  revalidatePath("/", "layout");
  return {};
}

const passkeyInput = passkeyKeySchema.extend({ label: z.string().trim().min(1).max(60) });

/** One more way to open the same vault. The master password and the recovery key keep working. */
export async function savePasskey(input: z.input<typeof passkeyInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = passkeyInput.safeParse(input);
  if (!parsed.success) return { error: SAVE_FAILED };
  const supabase = await createClient();
  const { error } = await supabase.from("vault_keys").insert({ type: "passkey", ...parsed.data });
  if (error) return { error: SAVE_FAILED };
  await logActivity("passkey_added");
  revalidatePath("/", "layout");
  return {};
}

/** Only passkeys: the master and the recovery key can never be deleted from here. */
export async function deletePasskey(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("vault_keys").delete().eq("type", "passkey").eq("id", z.uuid().parse(input.id));
  if (error) return { error: SAVE_FAILED };
  await logActivity("passkey_removed");
  revalidatePath("/", "layout");
  return {};
}

/** The vault opens on the device, so the device has to say so. */
export async function reportVaultOpened() {
  await requireAdmin();
  await logActivity("vault_opened");
}
