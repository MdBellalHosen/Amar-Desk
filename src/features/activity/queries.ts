import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export type ActivityRow = { id: string; action: string; entity: string | null; device: string | null; created_at: string };

export async function getActivity(limit: number): Promise<ActivityRow[]> {
  const supabase = await createClient();
  return rows<ActivityRow>(
    supabase
      .from("activity_log")
      .select("id,action,entity,device,created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
  );
}
