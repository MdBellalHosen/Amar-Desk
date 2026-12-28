"use client";

import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import type { VaultKeys } from "./types";
import { UnlockForm } from "./unlock-form";
import { useVault } from "./vault-provider";

type VaultGateProps = { keys: VaultKeys; note?: ReactNode; children: (vaultKey: CryptoKey) => ReactNode };

/** Shows the children only while the vault is open. When it locks they leave the screen, and what they had decrypted with them. */
export function VaultGate({ keys, note, children }: VaultGateProps) {
  const { key } = useVault();
  if (key) return children(key);
  return (
    <div className="mx-auto max-w-md px-4 md:px-0">
      <div className="mb-5 grid size-14 place-items-center rounded-full bg-secondary">
        <Lock aria-hidden className="size-6 text-primary" />
      </div>
      {note && <p className="mb-5 text-muted-foreground">{note}</p>}
      <UnlockForm keys={keys} />
    </div>
  );
}
