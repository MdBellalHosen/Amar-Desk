import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Task } from "./types";

const COLUMNS = "id,title,priority,due_on,due_time,repeat_rule,subtasks,note,project_id,started_at,done_at";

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

export const DONE_SHOWN = 50;

/** One project's board. Of the finished ones only the latest: the count comes from project_counts. */
export async function getProjectTasks(projectId: string): Promise<Task[]> {
  const supabase = await createClient();
  const [open, done] = await Promise.all([
    getOpenTasks(),
    rows<Task>(
      supabase
        .from("tasks")
        .select(COLUMNS)
        .eq("project_id", projectId)
        .not("done_at", "is", null)
        .order("done_at", { ascending: false })
        .limit(DONE_SHOWN),
    ),
  ]);
  return [...open.filter((task) => task.project_id === projectId), ...done];
}
