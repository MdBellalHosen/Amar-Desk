"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { optionalLinkInput } from "@/lib/form-input";
import { fetchTitle } from "@/lib/link-title";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { parseTags } from "@/lib/tags";
import { siteName } from "./types";

const bookmarkInput = z.strictObject({
  id: z.uuid().optional(),
  url: optionalLinkInput(2000).refine((url) => url !== null, "Link দিন।"),
  title: z.string().trim().max(200, "শিরোনাম ২০০ অক্ষরের মধ্যে লিখুন।"),
  tags: z.string().max(1000).transform(parseTags),
});
export type BookmarkInput = z.input<typeof bookmarkInput>;

/** Without a title, the page itself is asked for one. If it does not answer, the name of the site will do. */
export async function saveBookmark(input: BookmarkInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = bookmarkInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, tags } = parsed.data;
  const url = parsed.data.url!;
  const found = parsed.data.title || (await fetchTitle(url));
  const bookmark = { url, tags, title: found || siteName(url) };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("bookmarks").update(bookmark).eq("id", id)
    : await supabase.from("bookmarks").insert(bookmark);
  if (error?.code === "23505") return { error: "এই link আগে থেকেই আছে।" };
  if (error) return { error: SAVE_FAILED };
  return saved(found ? undefined : "রাখা হয়েছে। Page-এর শিরোনাম পাওয়া যায়নি, চাইলে নিজে লিখে দিন।");
}

export async function markRead(input: { id: string; read: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("bookmarks")
    .update({ read_at: input.read ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteBookmark(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("bookmarks").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
