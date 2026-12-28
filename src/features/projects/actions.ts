"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { noteInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

/** "github.com/me/app" is fine too. Only http and https links are ever saved. */
const linkInput = z
  .string()
  .trim()
  .max(490, "Link অনেক বড়।")
  .transform((text, context) => {
    if (!text) return null;
    const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url && /^https?:$/.test(url.protocol) && url.hostname.includes(".")) return url.href;
    context.addIssue({ code: "custom", message: "Link ঠিক করে দিন, যেমন github.com/নাম/project।" });
    return z.NEVER;
  });

const projectInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Project-এর নাম দিন।").max(80, "নাম ৮০ অক্ষরের মধ্যে লিখুন।"),
  note: noteInput(2000, "২০০০"),
  repo_url: linkInput,
  live_url: linkInput,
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
