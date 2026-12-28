import type { MasterKey, PasskeyKey, RecoveryKey } from "@/lib/crypto/vault-key";

export type SavedPasskey = PasskeyKey & { id: string; label: string; created_at: string };
export type VaultKeys = { master: MasterKey; recovery: RecoveryKey; passkeys: SavedPasskey[] };
export type VaultRow = { id: string; version: number; ciphertext: string; iv: string };

export const VAULT_CATEGORIES = {
  social: "Social",
  email: "Email",
  code: "Code ও hosting",
  study: "পড়াশোনা",
  work: "কাজ",
  shopping: "কেনাকাটা",
  finance: "টাকা",
  other: "অন্যান্য",
} as const;
