import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Note } from "./types";

const COLUMNS = "id,title,body,tags,pinned_at,version,updated_at";

export async function getNotes(): Promise<Note[]> {
  const supabase = await createClient();
  return rows<Note>(
    supabase
      .from("notes")
      .select(COLUMNS)
      .order("pinned_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false }),
  );
}

export async function getNote(id: string): Promise<Note | null> {
  const supabase = await createClient();
  const [note] = await rows<Note>(supabase.from("notes").select(COLUMNS).eq("id", id));
  return note ?? null;
}
