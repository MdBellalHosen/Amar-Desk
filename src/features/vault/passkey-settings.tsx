"use client";

import { ScanFace, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { deviceName } from "@/features/activity/device";
import { isWrongKey } from "@/lib/crypto/aead";
import type { MasterProof } from "@/lib/crypto/vault-key";
import { friendlyDate, todayInDhaka } from "@/lib/dates";
import { deletePasskey, savePasskey } from "./actions";
import { passkeyProblem, usePasskeysHere } from "./passkey-unlock";
import type { SavedPasskey, VaultKeys } from "./types";

const loadPasskeys = () => import("@/lib/crypto/passkey");

/** Turns Face ID on for this device, and lists the devices where it is on. */
export function PasskeySettings({ keys, onDone }: { keys: VaultKeys; onDone: () => void }) {
  const [adding, setAdding] = useState(keys.passkeys.length === 0);
  const [possible, setPossible] = useState<boolean>();
  useEffect(() => {
    let current = true;
    void loadPasskeys()
      .then(({ hasFaceOrFinger }) => hasFaceOrFinger())
      .then((answer) => current && setPossible(answer));
    return () => {
      current = false;
    };
  }, []);

  return (
    <div className="mt-4 space-y-5">
      {keys.passkeys.length > 0 && (
        <ul aria-label="যেসব device-এ চালু" className="divide-y rounded-md border bg-card">
          {keys.passkeys.map((passkey) => (
            <PasskeyRow key={passkey.id} passkey={passkey} />
          ))}
        </ul>
      )}
      {possible === false && (
        <p className="text-muted-foreground">
          এই browser-এ Face ID বা fingerprint পাওয়া যাচ্ছে না। iPhone-এ iOS 18.4 বা নতুন লাগবে, আর Face ID চালু থাকতে হবে।
        </p>
      )}
      {possible && adding && <AddPasskey keys={keys} onDone={onDone} />}
      {possible && !adding && (
        <Button variant="outline" className="w-full" onClick={() => setAdding(true)}>
          <ScanFace aria-hidden /> এই device-এও চালু করুন
        </Button>
      )}
    </div>
  );
}

function PasskeyRow({ passkey }: { passkey: SavedPasskey }) {
  const [asking, setAsking] = useState(false);
  const { submit, error, pending } = useSubmit(deletePasskey, () => {
    toast("Face ID বাদ দেওয়া হয়েছে");
    void loadPasskeys().then(({ forgetPasskey }) => forgetPasskey(passkey.kdf_params.credential_id));
  });
  const today = todayInDhaka();
  return (
    <li className="pr-1 pl-3">
      <div className="flex min-h-13 items-center gap-3">
        <ScanFace aria-hidden className="size-5 shrink-0 text-primary" />
        <span className="flex-1">
          {passkey.label}
          <span className="block text-sm text-muted-foreground">
            {friendlyDate(todayInDhaka(new Date(passkey.created_at)), today)} থেকে
          </span>
        </span>
        {asking ? (
          <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => submit({ id: passkey.id })}>
            হ্যাঁ, বাদ দিন
          </Button>
        ) : (
          <Button size="icon" variant="ghost" aria-label={`${passkey.label}: Face ID বাদ দিন`} onClick={() => setAsking(true)}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      <FormError>{error}</FormError>
    </li>
  );
}

type Step = { name: "password" } | { name: "face"; proof: MasterProof } | { name: "again"; proof: MasterProof; credentialId: string };

/**
 * First the master password, because only it can wrap the Vault Key again. Then Face ID from a tap of its own:
 * a phone does not show the Face ID sheet long after the tap, and the master password takes a moment to check.
 */
function AddPasskey({ keys, onDone }: { keys: VaultKeys; onDone: () => void }) {
  const here = usePasskeysHere(keys.passkeys);
  const [step, setStep] = useState<Step>({ name: "password" });
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<void>, explain: (failure: unknown) => string) {
    setPending(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(explain(failure));
    }
    setPending(false);
  }

  const checkPassword = (event: FormEvent) => {
    event.preventDefault();
    void run(
      async () => {
        const { proveMaster } = await import("@/lib/crypto/vault-key");
        setStep({ name: "face", proof: await proveMaster(password, keys.master) });
        setPassword("");
      },
      (failure) => (isWrongKey(failure) ? "Master password মেলেনি।" : "যাচাই করা গেল না। আবার চেষ্টা করুন।"),
    );
  };

  async function save(proof: MasterProof, credentialId: string, secret: Uint8Array<ArrayBuffer>) {
    const { wrapForPasskey } = await import("@/lib/crypto/vault-key");
    const passkey = await wrapForPasskey(proof, secret, {
      kdf: "webauthn-prf-hkdf-sha256",
      v: 1,
      credential_id: credentialId,
      rp_id: location.hostname,
    });
    const result = await savePasskey({ ...passkey, label: deviceName(navigator.userAgent) });
    if (result.error) {
      void loadPasskeys().then(({ forgetPasskey }) => forgetPasskey(credentialId));
      setError(result.error);
    } else {
      toast("এখন থেকে Face ID দিয়েও vault খুলবে");
      onDone();
    }
  }

  const askFace = () =>
    run(async () => {
      if (step.name === "password") return;
      const passkeys = await loadPasskeys();
      if (step.name === "again") {
        const { credentialId, secret } = await passkeys.readPasskey([step.credentialId]);
        return save(step.proof, credentialId, secret);
      }
      const { credentialId, secret } = await passkeys.createPasskey(here.map((passkey) => passkey.kdf_params.credential_id));
      if (secret) return save(step.proof, credentialId, secret);
      setStep({ name: "again", proof: step.proof, credentialId });
    }, passkeyProblem);

  if (step.name === "password") {
    return (
      <form method="post" onSubmit={checkPassword} className="space-y-4">
        <p className="text-muted-foreground">
          Master password আগের মতোই কাজ করবে। Face ID না মিললে iPhone নিজের passcode চায়, তাই যে আপনার passcode জানে, সে vault-ও খুলতে পারবে।
        </p>
        <PasswordField
          label="Master password"
          autoComplete="off"
          data-1p-ignore
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "দেখা হচ্ছে…" : "এগিয়ে যান"}
        </Button>
      </form>
    );
  }
  return (
    <div className="space-y-4">
      <p>
        {step.name === "face"
          ? "Master password মিলেছে। এবার এই device-এ একটা passkey বসবে। সেটা দিয়ে শুধু এই vault খোলে।"
          : "প্রায় শেষ। চাবিটা মিলিয়ে নিতে আরেকবার মুখ বা আঙুল দিন।"}
      </p>
      <FormError>{error}</FormError>
      <Button className="w-full" disabled={pending} onClick={() => void askFace()}>
        <ScanFace aria-hidden /> {pending ? "অপেক্ষা…" : step.name === "face" ? "Face ID চালু করুন" : "আরেকবার Face ID দিন"}
      </Button>
    </div>
  );
}
