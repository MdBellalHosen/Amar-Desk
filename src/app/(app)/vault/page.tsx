import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { getVaultKeys, getVaultRows } from "@/features/vault/queries";
import { VaultView } from "@/features/vault/vault-contents";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Vault" };

export default async function VaultPage() {
  await requireAdmin();
  const [keys, rows] = await Promise.all([getVaultKeys(), getVaultRows()]);
  return (
    <>
      <PageTitle title="Password Vault" back="/more" />
      <VaultView keys={keys} rows={rows} />
    </>
  );
}
