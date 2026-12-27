import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Task } from "./types";

const COLUMNS = "id,title,priority,due_on,due_time,repeat_rule,subtasks,note,done_at";

export const getOpenTasks = cache(async (): Promise<Task[]> => {
  const supabase = await createClient();
  return rows<Task>(
    supabase
      .from("tasks")
      .select(COLUMNS)
      .is("done_at", null)
      .order("due_on", { nullsFirst: false })
      .order("priority")
      .order("due_time", { nullsFirst: false })
      .order("created_at"),
  );
});

export async function getDoneTasks(): Promise<Task[]> {
  const supabase = await createClient();
  return rows<Task>(
    supabase.from("tasks").select(COLUMNS).not("done_at", "is", null).order("done_at", { ascending: false }).limit(100),
  );
}
