import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { DocumentRow } from "./types";

const COLUMNS =
  "id,mode,category,folder,size,expires_on,title,mime_type,tags,file_iv,meta_ciphertext,meta_iv,version,deleted_at,created_at";
const PAGE = 1000;

export async function getDocuments(where: "active" | "trash"): Promise<DocumentRow[]> {
  const supabase = await createClient();
  const all: DocumentRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await rows<DocumentRow>(
      supabase
        .from("documents")
        .select(COLUMNS)
        .not("uploaded_at", "is", null)
        .filter("deleted_at", where === "active" ? "is" : "not.is", null)
        .order(where === "active" ? "created_at" : "deleted_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

/** Documents that run out some day, the nearest first. */
export async function getExpiringDocuments(from = "0001-01-01", to = "9999-12-31"): Promise<DocumentRow[]> {
  const supabase = await createClient();
  return rows<DocumentRow>(
    supabase
      .from("documents")
      .select(COLUMNS)
      .not("uploaded_at", "is", null)
      .is("deleted_at", null)
      .gte("expires_on", from)
      .lte("expires_on", to)
      .order("expires_on")
      .limit(PAGE),
  );
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const supabase = await createClient();
  const [row] = await rows<DocumentRow>(
    supabase.from("documents").select(COLUMNS).eq("id", id).not("uploaded_at", "is", null),
  );
  return row ?? null;
}

export async function getUsedBytes(): Promise<number> {
  const supabase = await createClient();
  const [usage] = await rows<{ bytes: number }>(supabase.rpc("documents_usage"));
  return usage.bytes;
}

/** Is there anything for purgeDocuments to clean up? */
export async function hasLeftovers(): Promise<boolean> {
  const supabase = await createClient();
  const { trash, unfinished } = purgeLimits();
  const found = await Promise.all([
    rows(supabase.from("documents").select("id").lt("deleted_at", trash).limit(1)),
    rows(supabase.from("documents").select("id").is("uploaded_at", null).eq("restoring", false).lt("created_at", unfinished).limit(1)),
  ]);
  return found.some((list) => list.length > 0);
}

const DAY = 86_400_000;
/** The Trash keeps a file for 30 days (PRD M04). An upload that never finished is kept for one. */
export function purgeLimits(now = Date.now()) {
  return { trash: new Date(now - 30 * DAY).toISOString(), unfinished: new Date(now - DAY).toISOString() };
}
