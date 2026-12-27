import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { getDocuments } from "@/features/documents/queries";
import { TrashList } from "@/features/documents/trash-list";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Trash" };

export default async function TrashPage() {
  await requireAdmin();
  const rows = await getDocuments("trash");
  return (
    <>
      <PageTitle title="Trash" back="/documents">
        {rows.length > 0 ? "৩০ দিন পর এগুলো স্থায়ীভাবে মুছে যাবে।" : "Trash খালি।"}
      </PageTitle>
      {/* eslint-disable-next-line react-hooks/purity -- a server page, rendered once per request */}
      {rows.length > 0 && <TrashList rows={rows} now={Date.now()} />}
    </>
  );
}
