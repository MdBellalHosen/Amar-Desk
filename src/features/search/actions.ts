"use server";

import { getDocuments } from "@/features/documents/queries";
import type { DocumentRow } from "@/features/documents/types";
import { getAllJournal } from "@/features/journal/queries";
import type { JournalRow } from "@/features/journal/types";
import { getVaultRows } from "@/features/vault/queries";
import type { VaultRow } from "@/features/vault/types";
import { requireAdmin } from "@/lib/auth/session";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export type SearchHit = {
  kind:
    | "transaction"
    | "task"
    | "note"
    | "document"
    | "place"
    | "bill"
    | "loan"
    | "project"
    | "expiry"
    | "goal"
    | "habit"
    | "contact"
    | "bookmark"
    | "course";
  id: string;
  title: string;
  detail: string | null;
  happened_on: string | null;
};

export async function searchEverything(query: string): Promise<SearchHit[]> {
  await requireAdmin();
  const text = String(query).trim().slice(0, 200);
  if (!text) return [];
  const supabase = await createClient();
  return rows<SearchHit>(supabase.rpc("search_all", { query: text }));
}

/** Ciphertext only. The browser opens it and searches there, because the server cannot (PRD M22). */
export async function getLockedRows(): Promise<{ items: VaultRow[]; documents: DocumentRow[]; journal: JournalRow[] }> {
  await requireAdmin();
  const [items, documents, journal] = await Promise.all([getVaultRows(), getDocuments("active"), getAllJournal()]);
  return { items, journal, documents: documents.filter((row) => row.mode === "locked") };
}
