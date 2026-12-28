import type { Metadata } from "next";
import { Meter } from "@/components/meter";
import { PageTitle } from "@/components/page-title";
import { DocumentList, TrashLink } from "@/features/documents/document-list";
import { getDocuments, getUsedBytes, hasLeftovers } from "@/features/documents/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";
import { formatSize, STORAGE_BYTES } from "@/lib/files";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage() {
  await requireAdmin();
  const [rows, trash, used, needsPurge, keys] = await Promise.all([
    getDocuments("active"),
    getDocuments("trash"),
    getUsedBytes(),
    hasLeftovers(),
    getVaultKeys(),
  ]);
  const share = used / STORAGE_BYTES;
  const usedText = `1 GB-র মধ্যে ${formatSize(used)} লেগেছে`;

  return (
    <>
      <PageTitle title="Documents" back="/more" />
      <DocumentList rows={rows} keys={keys} today={todayInDhaka()} needsPurge={needsPurge} />
      <div className="mt-8 px-4 md:px-0">
        <p className="mb-1.5 text-sm text-muted-foreground">Storage: {usedText}</p>
        <Meter label="Storage" text={usedText} value={used} max={STORAGE_BYTES} tone={share >= 0.8 ? "over" : "ok"} />
        {share >= 0.8 && (
          <p className="mt-1 text-destructive">জায়গা প্রায় শেষ। পুরনো file নামিয়ে রেখে Trash থেকে স্থায়ীভাবে মুছুন।</p>
        )}
        <p className="mt-3">
          <TrashLink count={trash.length} />
        </p>
      </div>
    </>
  );
}
