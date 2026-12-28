import "server-only";
import { cache } from "react";
import type { WrappedKey } from "@/lib/crypto/vault-key";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { VaultKeys, VaultRow } from "./types";

const PAGE = 1000; // the most Supabase returns at once

type KeyRow = WrappedKey & { id: string; type: "master" | "recovery" | "passkey"; label: string | null; created_at: string };

/** Ciphertext and public parameters. Useless without the master password, the recovery key or a passkey. */
export const getVaultKeys = cache(async (): Promise<VaultKeys> => {
  const supabase = await createClient();
  const keys = await rows<KeyRow>(
    supabase.from("vault_keys").select("id,type,label,created_at,salt,kdf_params,wrapped_key,iv").order("created_at"),
  );
  const only = (type: KeyRow["type"]) => {
    const found = keys.find((key) => key.type === type);
    if (!found) throw new Error(`Vault key is missing: ${type}`);
    const { salt, kdf_params, wrapped_key, iv } = found;
    return { salt, kdf_params, wrapped_key, iv };
  };
  const passkeys = keys.filter((key) => key.type === "passkey");
  return { master: only("master"), recovery: only("recovery"), passkeys } as VaultKeys;
});

export async function getVaultRows(): Promise<VaultRow[]> {
  const supabase = await createClient();
  const all: VaultRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await rows<VaultRow>(
      supabase.from("vault_items").select("id,version,ciphertext,iv").order("id").range(from, from + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}
