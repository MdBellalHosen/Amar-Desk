import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { BackLink } from "@/components/page-title";
import { DocumentView } from "@/features/documents/document-view";
import { getDocument, getDocuments } from "@/features/documents/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [row, all, keys] = await Promise.all([getDocument(id), getDocuments("active"), getVaultKeys()]);
  if (!row || row.deleted_at) notFound();
  const folders = [...new Set(all.flatMap((item) => item.folder ?? []))];
  return (
    <>
      <div className="px-4 md:px-0">
        <BackLink href="/documents" />
      </div>
      <DocumentView row={row} keys={keys} folders={folders} today={todayInDhaka()} />
    </>
  );
}
