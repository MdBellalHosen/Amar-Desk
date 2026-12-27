import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export type Counts = Record<string, number>;

export const getCounts = cache(async (): Promise<Counts> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("data_counts");
  if (error) throw new Error("Database read failed", { cause: error });
  return data as Counts;
});
export const isEmpty = (counts: Counts) => Object.values(counts).every((count) => count === 0);

export const getLastBackup = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const [settings] = await rows<{ last_backup_at: string | null }>(
    supabase.from("settings").select("last_backup_at"),
  );
  return settings?.last_backup_at ?? null;
});

const WEEK = 7 * 86_400_000;
/** PRD M23: once a week. Nothing to save means nothing to remind about. */
export async function backupIsDue(): Promise<boolean> {
  const [last, counts] = await Promise.all([getLastBackup(), getCounts()]);
  return !isEmpty(counts) && (last === null || Date.now() - Date.parse(last) > WEEK);
}

/** Files that a restore still has to send. */
export async function getWaitingFiles(): Promise<string[]> {
  const supabase = await createClient();
  const waiting = await rows<{ id: string }>(supabase.from("documents").select("id").is("uploaded_at", null).eq("restoring", true));
  return waiting.map((row) => row.id);
}

/** Even one in the Trash. A restore needs a database without any (see restore_data). */
export async function hasDocuments(): Promise<boolean> {
  const supabase = await createClient();
  return (await rows(supabase.from("documents").select("id").limit(1))).length > 0;
}
