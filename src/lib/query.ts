import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";

/** Reads for a page. A failed read shows the error page instead of an empty list that looks real. */
export async function rows<T>(query: PromiseLike<{ data: unknown; error: PostgrestError | null }>) {
  const { data, error } = await query;
  if (error) throw new Error("Database read failed", { cause: error });
  return (data ?? []) as T[];
}

export type ActionResult = { error?: string };
export const SAVE_FAILED = "Save হয়নি। Internet দেখে আবার চেষ্টা করুন।";
