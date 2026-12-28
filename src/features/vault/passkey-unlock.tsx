"use client";

import { ScanFace } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { reportVaultOpened } from "./actions";
import type { SavedPasskey } from "./types";
import { useVault } from "./vault-provider";

const never = () => () => {};

/** A passkey belongs to one web address, so one made on localhost is no use on the real site. */
export function usePasskeysHere(passkeys: SavedPasskey[]): SavedPasskey[] {
  const host = useSyncExternalStore(never, () => location.hostname, () => "");
  return passkeys.filter((passkey) => passkey.kdf_params.rp_id === host);
}

/** What went wrong while the phone was asking for a face or a finger, in words. */
export function passkeyProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "Face ID নেওয়া হয়নি। আবার চাপুন।";
  if (name === "InvalidStateError") return "এই device-এ Face ID আগে থেকেই চালু আছে।";
  return "এই device-এ Face ID দিয়ে vault খোলা যাচ্ছে না। iPhone-এ iOS 18.4 বা নতুন লাগবে।";
}

/** Shows only when there is a passkey for this address. The master password form stays right below it. */
export function PasskeyUnlock({ passkeys }: { passkeys: SavedPasskey[] }) {
  const vault = useVault();
  const here = usePasskeysHere(passkeys);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  if (here.length === 0) return null;

  async function unlock() {
    setPending(true);
    setError(undefined);
    try {
      const [{ readPasskey }, { unlockWithPasskey }] = await Promise.all([
        import("@/lib/crypto/passkey"),
        import("@/lib/crypto/vault-key"),
      ]);
      const { credentialId, secret } = await readPasskey(here.map((passkey) => passkey.kdf_params.credential_id));
      const wrapped = here.find((passkey) => passkey.kdf_params.credential_id === credentialId);
      if (!wrapped) throw new Error("Unknown passkey");
      vault.open(await unlockWithPasskey(secret, wrapped));
      void reportVaultOpened().catch(() => {});
    } catch (failure) {
      setError(`${passkeyProblem(failure)} নাহলে নিচে master password দিন।`);
      setPending(false);
    }
  }

  return (
    <div className="mb-7 space-y-3 border-b pb-7">
      <Button className="w-full" disabled={pending} onClick={unlock}>
        <ScanFace aria-hidden /> {pending ? "খোলা হচ্ছে…" : "Face ID বা fingerprint দিয়ে খুলুন"}
      </Button>
      <FormError>{error}</FormError>
    </div>
  );
}
