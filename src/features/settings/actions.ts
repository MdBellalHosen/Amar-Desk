"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const changes = z.strictObject({
  hide_balance: z.boolean().optional(),
  dashboard_order: z.array(z.string().max(20)).max(10).optional(),
});

export async function saveSettings(input: z.input<typeof changes>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = changes.safeParse(input);
  if (!parsed.success) return { error: SAVE_FAILED };
  const supabase = await createClient();
  const { error } = await supabase.from("settings").upsert(parsed.data, { onConflict: "user_id" });
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/", "layout");
  return {};
}
