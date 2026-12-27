import { Download } from "lucide-react";
import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { CheckAndRestore, CreateBackup, DiscardWaiting } from "@/features/backup/backup-view";
import { getCounts, getLastBackup, getWaitingFiles, hasDocuments, isEmpty } from "@/features/backup/queries";
import { getDocuments } from "@/features/documents/queries";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { friendlyDate, todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Backup" };

export default async function BackupPage() {
  await requireAdmin();
  const [keys, counts, last, waiting, documents, anyDocument] = await Promise.all([
    getVaultKeys(),
    getCounts(),
    getLastBackup(),
    getWaitingFiles(),
    getDocuments("active"),
    hasDocuments(),
  ]);
  const empty = isEmpty(counts) && !anyDocument;
  const fileBytes = documents.reduce((sum, row) => sum + row.size, 0);

  return (
    <>
      <PageTitle title="Backup" back="/more">
        Supabase-এর free plan-এ নিজে থেকে backup হয় না। সপ্তাহে একবার নিন।
      </PageTitle>

      {!empty && (
        <section aria-labelledby="create" className="mb-10 px-4 md:px-0">
          <h2 id="create" className="text-xl font-semibold">
            নতুন backup
          </h2>
          <p className="mb-3 text-muted-foreground">
            {last ? `শেষবার ${friendlyDate(todayInDhaka(new Date(last)), todayInDhaka())}` : "এখনো কোনো backup নেই"}
          </p>
          <CreateBackup keys={keys} fileBytes={fileBytes} />
        </section>
      )}

      <section aria-labelledby="restore" className="mb-10 px-4 md:px-0">
        <h2 id="restore" className="text-xl font-semibold">
          {empty ? "Backup থেকে ফেরান" : "Backup পরীক্ষা"}
        </h2>
        <p className="mb-3 text-muted-foreground">
          {waiting.length > 0
            ? "আগের বার কিছু file বাকি রয়ে গেছে। একই backup দিন, বাকিগুলো থেকে শুরু হবে।"
            : empty
              ? "এই account এখনো খালি, তাই backup থেকে সব ফেরানো যাবে।"
              : "পুরনো backup এখনো খোলে কি না দেখে নিন। এতে এখানকার কিছু বদলায় না।"}
        </p>
        <CheckAndRestore databaseIsEmpty={empty} filesWaiting={waiting.length} />
        {waiting.length > 0 && <DiscardWaiting />}
      </section>

      {counts.transactions > 0 && (
        <section aria-labelledby="csv" className="px-4 md:px-0">
          <h2 id="csv" className="text-xl font-semibold">
            CSV
          </h2>
          <p className="mb-3 text-muted-foreground">Excel বা Google Sheets-এ খোলার জন্য। এটা encrypted নয়।</p>
          <Button asChild variant="outline" size="sm">
            <a href="/backup/transactions" download>
              <Download aria-hidden /> আয় ও ব্যয়ের CSV
            </a>
          </Button>
        </section>
      )}
    </>
  );
}
