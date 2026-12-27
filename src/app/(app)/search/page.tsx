import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { SearchView } from "@/features/search/search-view";
import { getVaultKeys } from "@/features/vault/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="খুঁজুন" back="/" />
      <SearchView keys={await getVaultKeys()} today={todayInDhaka()} />
    </>
  );
}
