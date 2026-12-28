import "server-only";
import { addMonths, monthStart } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { JournalRow } from "./types";

const COLUMNS = "id,entry_date,version,ciphertext,iv";
const PAGE = 1000; // the most Supabase returns at once

export async function getJournalMonth(month: string): Promise<JournalRow[]> {
  const supabase = await createClient();
  return rows<JournalRow>(
    supabase
      .from("journal_entries")
      .select(COLUMNS)
      .gte("entry_date", monthStart(month))
      .lt("entry_date", monthStart(addMonths(month, 1)))
      .order("entry_date", { ascending: false }),
  );
}

export async function getJournalDay(date: string): Promise<JournalRow | null> {
  const supabase = await createClient();
  const [row] = await rows<JournalRow>(supabase.from("journal_entries").select(COLUMNS).eq("entry_date", date));
  return row ?? null;
}

/** For the search in the browser. Still ciphertext. */
export async function getAllJournal(): Promise<JournalRow[]> {
  const supabase = await createClient();
  const all: JournalRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await rows<JournalRow>(
      supabase.from("journal_entries").select(COLUMNS).order("entry_date", { ascending: false }).range(from, from + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}
