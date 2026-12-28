import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Bookmark } from "./types";

const PAGE = 1000; // the most Supabase returns at once

/** The newest first. */
export async function getBookmarks(): Promise<Bookmark[]> {
  const supabase = await createClient();
  const all: Bookmark[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await rows<Bookmark>(
      supabase
        .from("bookmarks")
        .select("id,url,title,tags,read_at")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}
