import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { DocumentList, TrashLink } from "@/features/documents/document-list";
import { getDocuments, getUsedBytes, hasLeftovers } from "@/features/documents/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";
import { formatSize, STORAGE_BYTES } from "@/lib/files";
import { cn } from "@/lib/utils";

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
  const share = Math.min(1, used / STORAGE_BYTES);

  return (
    <>
      <PageTitle title="Documents" back="/more" />
      <DocumentList rows={rows} keys={keys} today={todayInDhaka()} needsPurge={needsPurge} />
      <div className="mt-8 px-4 md:px-0">
        <p id="storage" className="text-sm text-muted-foreground">
          Storage: 1 GB-র মধ্যে {formatSize(used)} লেগেছে
        </p>
        <div
          role="meter"
          aria-labelledby="storage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-border"
        >
          <div
            className={cn("h-full rounded-full", share >= 0.8 ? "bg-destructive" : "bg-primary")}
            style={{ width: `${Math.max(1, share * 100)}%` }}
          />
        </div>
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
