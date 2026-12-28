import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Goal } from "./types";

/** The nearest date first, and what is reached goes to the end. */
export async function getGoals(): Promise<Goal[]> {
  const supabase = await createClient();
  const goals = await rows<Goal>(
    supabase
      .from("goals")
      .select("id,title,kind,unit,target,current,due_on,note")
      .order("due_on", { nullsFirst: false })
      .order("created_at"),
  );
  return goals.sort((a, b) => Number(a.current >= a.target) - Number(b.current >= b.target));
}
