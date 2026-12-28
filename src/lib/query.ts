import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

/** Reads for a page. A failed read shows the error page instead of an empty list that looks real. */
export async function rows<T>(query: PromiseLike<{ data: unknown; error: PostgrestError | null }>) {
  const { data, error } = await query;
  if (error) throw new Error("Database read failed", { cause: error });
  return (data ?? []) as T[];
}

/** `notice`: it was saved, and there is something the Admin should know. */
export type ActionResult = { error?: string; notice?: string };
export const SAVE_FAILED = "Save হয়নি। Internet দেখে আবার চেষ্টা করুন।";

/** The end of an action that worked: every page reads its data again. */
export function saved(notice?: string): ActionResult {
  revalidatePath("/", "layout");
  return { notice };
}
