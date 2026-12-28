import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Project, ProjectCounts } from "./types";

export const getProjects = cache(async (): Promise<Project[]> => {
  const supabase = await createClient();
  return rows<Project>(
    supabase.from("projects").select("id,name,note,repo_url,live_url,archived_at").order("created_at", { ascending: false }),
  );
});

export const getProjectCounts = cache(async (): Promise<Map<string, ProjectCounts>> => {
  const supabase = await createClient();
  const counts = await rows<ProjectCounts & { project_id: string }>(supabase.rpc("project_counts"));
  return new Map(counts.map(({ project_id, ...count }) => [project_id, count]));
});
