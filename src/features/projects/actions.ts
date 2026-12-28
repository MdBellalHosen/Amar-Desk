"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { noteInput, optionalLinkInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const projectInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Project-এর নাম দিন।").max(80, "নাম ৮০ অক্ষরের মধ্যে লিখুন।"),
  note: noteInput(2000, "২০০০"),
  repo_url: optionalLinkInput(),
  live_url: optionalLinkInput(),
});

export async function saveProject(input: z.input<typeof projectInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = projectInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...project } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("projects").update(project).eq("id", id)
    : await supabase.from("projects").insert(project);
  return error ? { error: SAVE_FAILED } : saved();
}

export async function archiveProject(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("projects")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}

/** Its tasks stay in Tasks, without a project. The page it was on is gone, so this leads back to the list. */
export async function deleteProject(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", z.uuid().parse(input.id));
  if (error) return { error: SAVE_FAILED };
  saved();
  redirect("/projects");
}
