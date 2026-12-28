"use client";

import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { StrengthMeter } from "@/components/strength-meter";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isWrongKey } from "@/lib/crypto/aead";
import { isAcceptablePassword } from "@/lib/password-rules";
import { replaceMasterKey, reportVaultOpened } from "./actions";
import { PasskeyUnlock, usePasskeysHere } from "./passkey-unlock";
import type { VaultKeys } from "./types";
import { useVault } from "./vault-provider";

const NOT_NOW = "Vault খোলা গেল না। Internet দেখে আবার চেষ্টা করুন।";

/** Key derivation keeps the phone busy for a moment. Let the button repaint first. */
const repaint = () => new Promise((resolve) => setTimeout(resolve, 50));

export function UnlockForm({ keys }: { keys: VaultKeys }) {
  const [forgot, setForgot] = useState(false);
  return forgot ? (
    <RecoveryForm keys={keys} onBack={() => setForgot(false)} />
  ) : (
    <>
      <PasskeyUnlock passkeys={keys.passkeys} />
      <MasterForm keys={keys} onForgot={() => setForgot(true)} />
    </>
  );
}

function MasterForm({ keys, onForgot }: { keys: VaultKeys; onForgot: () => void }) {
  const vault = useVault();
  const hasPasskey = usePasskeysHere(keys.passkeys).length > 0;
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await repaint();
      const { unlockWithMasterPassword } = await import("@/lib/crypto/vault-key");
      vault.open(await unlockWithMasterPassword(password, keys.master));
      void reportVaultOpened().catch(() => {});
    } catch (failure) {
      setError(isWrongKey(failure) ? "Master password মেলেনি।" : NOT_NOW);
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <PasswordField
        label="Master password"
        autoComplete="off"
        data-1p-ignore
        autoFocus={keys.passkeys.length === 0} // the keyboard would cover the Face ID button
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <FormError>{error}</FormError>
      <Button type="submit" variant={hasPasskey ? "outline" : "default"} className="w-full" disabled={pending}>
        {pending ? "খোলা হচ্ছে…" : "Vault খুলুন"}
      </Button>
      <Button variant="ghost" className="w-full" disabled={pending} onClick={onForgot}>
        Master password ভুলে গেছি
      </Button>
    </form>
  );
}

/** The recovery key opens the vault once, and a new master password is set on the way in. */
function RecoveryForm({ keys, onBack }: { keys: VaultKeys; onBack: () => void }) {
  const vault = useVault();
  const [recoveryKey, setRecoveryKey] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    const problem = await changeMaster({ recoveryKey, wrapped: keys.recovery }, password, repeat, vault.open);
    if (problem) {
      setError(problem);
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <p className="text-muted-foreground">Setup-এর সময় কাগজে লেখা recovery key দিন, আর নতুন একটা master password বসান।</p>
      <div>
        <Label htmlFor="recovery-key" className="mb-1.5">
          Recovery key
        </Label>
        <Textarea
          id="recovery-key"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          required
          rows={3}
          value={recoveryKey}
          onChange={(event) => setRecoveryKey(event.target.value)}
          className="tracking-[0.1em] uppercase"
        />
      </div>
      <NewMasterFields password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} />
      <FormError>{error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "খোলা হচ্ছে…" : "নতুন master password দিয়ে খুলুন"}
      </Button>
      <Button variant="ghost" className="w-full" disabled={pending} onClick={onBack}>
        ফিরে যান
      </Button>
    </form>
  );
}

type NewMasterFieldsProps = {
  password: string;
  repeat: string;
  onPassword: (text: string) => void;
  onRepeat: (text: string) => void;
};

function NewMasterFields({ password, repeat, onPassword, onRepeat }: NewMasterFieldsProps) {
  return (
    <>
      <PasswordField
        label="নতুন master password"
        autoComplete="off"
        data-1p-ignore
        required
        value={password}
        onChange={(event) => onPassword(event.target.value)}
        hint={<StrengthMeter password={password} />}
      />
      <PasswordField
        label="নতুনটা আবার লিখুন"
        autoComplete="off"
        data-1p-ignore
        required
        value={repeat}
        onChange={(event) => onRepeat(event.target.value)}
      />
    </>
  );
}

type Proof = Parameters<typeof import("@/lib/crypto/vault-key").rewrapForNewMaster>[0];

/** Returns what went wrong, or nothing once the new master password is saved. */
async function changeMaster(proof: Proof, password: string, repeat: string, onDone: (key: CryptoKey) => void) {
  if (!isAcceptablePassword(password)) return "আরও লম্বা বা শক্ত master password দিন।";
  if (password !== repeat) return "নতুন master password দুই ঘরে এক নয়।";
  try {
    await repaint();
    const [{ rewrapForNewMaster }, { parseRecoveryKey }] = await Promise.all([
      import("@/lib/crypto/vault-key"),
      import("@/lib/crypto/recovery-key"),
    ]);
    if ("recoveryKey" in proof && !(await parseRecoveryKey(proof.recoveryKey))) {
      return "Recovery key ঠিকমতো লেখা হয়নি। কোনো অক্ষর ভুল বা কম আছে।";
    }
    const { master, key } = await rewrapForNewMaster(proof, password);
    const result = await replaceMasterKey(master);
    if (result.error) return result.error;
    toast("নতুন master password বসেছে");
    onDone(key);
  } catch (failure) {
    if (!isWrongKey(failure)) return NOT_NOW;
    return "password" in proof ? "এখনকার master password মেলেনি।" : "এই recovery key এই vault-এর নয়।";
  }
}

export function ChangeMasterForm({ keys, onDone }: { keys: VaultKeys; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    const problem = await changeMaster({ password: current, wrapped: keys.master }, password, repeat, onDone);
    if (problem) {
      setError(problem);
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="mt-4 space-y-4">
      <PasswordField
        label="এখনকার master password"
        autoComplete="off"
        data-1p-ignore
        required
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <NewMasterFields password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} />
      <FormError>{error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "বদলানো হচ্ছে…" : "Master password বদলান"}
      </Button>
      <p className="text-sm text-muted-foreground">Recovery key আগেরটাই থাকবে।</p>
    </form>
  );
}
