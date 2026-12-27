"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { StrengthMeter } from "@/components/strength-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizePassword } from "@/lib/crypto/kdf";
import { normalizeRecoveryText } from "@/lib/crypto/recovery-key";
import type { createVaultKeys } from "@/lib/crypto/vault-key";
import { toBanglaDigits } from "@/lib/digits";
import { isAcceptablePassword } from "@/lib/password-rules";
import { changeSetupPassword, saveVaultKeys } from "./actions";
import { SetupHeader } from "./setup-steps";

type VaultKeys = Awaited<ReturnType<typeof createVaultKeys>>;
type Step = { name: "password" } | { name: "master" } | { name: "recovery"; keys: VaultKeys };

const CONNECTION_ERROR = "Server-এ পৌঁছানো যাচ্ছে না। Internet দেখে আবার চাপুন।";

/**
 * Steps 2 to 4. Nothing is final until the recovery key is confirmed, so closing the page
 * early just starts again from step 2. The master password and the recovery key stay in this
 * component's memory: their inputs have no name, and no action receives them.
 */
export function SetupWizard({ passwordChanged }: { passwordChanged: boolean }) {
  const [step, setStep] = useState<Step>({ name: "password" });
  const [loginPassword, setLoginPassword] = useState("");

  if (step.name === "password") {
    return (
      <PasswordStep
        resumed={passwordChanged}
        onDone={(password) => {
          setLoginPassword(password);
          setStep({ name: "master" });
        }}
      />
    );
  }
  if (step.name === "master") {
    return (
      <MasterStep
        loginPassword={loginPassword}
        onDone={(keys) => {
          setLoginPassword("");
          setStep({ name: "recovery", keys });
        }}
      />
    );
  }
  return <RecoveryStep keys={step.keys} />;
}

function PasswordStep({ resumed, onDone }: { resumed: boolean; onDone: (password: string) => void }) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [current, setCurrent] = useState("");
  const [needsCurrent, setNeedsCurrent] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isAcceptablePassword(password)) return setError("আরও লম্বা বা শক্ত password দিন।");
    if (password !== repeat) return setError("দুই ঘরের password এক নয়।");
    setPending(true);
    setError(undefined);
    try {
      const result = await changeSetupPassword(password, current || undefined);
      if (result.ok) return onDone(password);
      setError(result.error);
      if (result.needsCurrent) setNeedsCurrent(true);
    } catch {
      setError(CONNECTION_ERROR);
    }
    setPending(false);
  }

  return (
    <>
      <SetupHeader step={2} title="নতুন login password">
        <p>
          {resumed
            ? "আগের বার যে নতুন password দিয়েছিলেন সেটাই দিন, অথবা আরেকটা বসান।"
            : "Temporary password আর চলবে না। এটা দিয়ে প্রতিবার login করবেন।"}
        </p>
      </SetupHeader>
      <form method="post" onSubmit={submit} className="space-y-4">
        {needsCurrent && (
          <PasswordField
            label="এখনকার password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        )}
        <PasswordField
          label="নতুন password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={<StrengthMeter password={password} />}
        />
        <PasswordField
          label="আবার লিখুন"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Save হচ্ছে…" : "Password বসান"}
        </Button>
      </form>
    </>
  );
}

function MasterStep({ loginPassword, onDone }: { loginPassword: string; onDone: (keys: VaultKeys) => void }) {
  const [master, setMaster] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const same = (a: string, b: string) =>
      normalizePassword(a).toLowerCase() === normalizePassword(b).toLowerCase();
    if (!isAcceptablePassword(master)) return setError("আরও লম্বা বা শক্ত master password দিন।");
    if (same(master, loginPassword)) return setError("Master password আর login password আলাদা হতে হবে।");
    if (master !== repeat) return setError("দুই ঘরের master password এক নয়।");
    setPending(true);
    setError(undefined);
    try {
      // Let the button repaint first: the key derivation keeps the phone busy for a moment.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const { createVaultKeys } = await import("@/lib/crypto/vault-key");
      onDone(await createVaultKeys(master));
    } catch {
      setError("Key তৈরি হয়নি। অন্য app বন্ধ করে আবার চাপুন।");
      setPending(false);
    }
  }

  return (
    <>
      <SetupHeader step={3} title="Master password">
        <p>Vault খুলতে এটা লাগবে। এটা শুধু এই device-এ থাকে, server-এ যায় না, তাই কেউ reset করে দিতে পারবে না।</p>
      </SetupHeader>
      <form method="post" onSubmit={submit} className="space-y-4">
        <PasswordField
          label="Master password"
          autoComplete="off"
          data-1p-ignore
          value={master}
          onChange={(event) => setMaster(event.target.value)}
          hint={<StrengthMeter password={master} />}
        />
        <PasswordField
          label="আবার লিখুন"
          autoComplete="off"
          data-1p-ignore
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Key তৈরি হচ্ছে…" : "Vault-এর key তৈরি করুন"}
        </Button>
      </form>
    </>
  );
}

/** Two different groups, picked at random, to prove the key was really written down. */
function pickGroups(count: number): [number, number] {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2));
  const first = a % count;
  const second = (first + 1 + (b % (count - 1))) % count;
  return first < second ? [first, second] : [second, first];
}

function RecoveryStep({ keys }: { keys: VaultKeys }) {
  const router = useRouter();
  const groups = keys.recoveryKey.split("-");
  const [asked] = useState(() => pickGroups(groups.length));
  const [confirming, setConfirming] = useState(false);
  const [answers, setAnswers] = useState(["", ""]);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (asked.some((group, i) => normalizeRecoveryText(answers[i]) !== groups[group])) {
      return setError("মেলেনি। কাগজে লেখা ভাগ দুটো দেখে আবার লিখুন।");
    }
    setPending(true);
    setError(undefined);
    try {
      const result = await saveVaultKeys({ master: keys.master, recovery: keys.recovery });
      if (!result.error) return router.replace("/setup/backup");
      setError(result.error);
    } catch {
      setError(CONNECTION_ERROR);
    }
    setPending(false);
  }

  if (!confirming) {
    return (
      <>
        <SetupHeader step={4} title="Recovery key লিখে রাখুন">
          <p>
            Master password ভুলে গেলে এটাই একমাত্র উপায়। <strong className="text-foreground">এই key আর কখনো দেখানো হবে না।</strong>
          </p>
          <p>দুটোই হারালে vault আর কেউ খুলতে পারবে না।</p>
        </SetupHeader>
        <ol
          aria-label="Recovery key"
          data-testid="recovery-key"
          className="mb-4 grid grid-cols-2 gap-x-6 rounded-sm border bg-background px-4 py-2 sm:grid-cols-3"
        >
          {groups.map((group, index) => (
            <li key={index} className="flex items-baseline gap-3 py-1">
              <span className="w-5 text-right text-sm text-muted-foreground">{toBanglaDigits(index + 1)}</span>
              <span className="text-lg font-medium tracking-[0.12em] tabular-nums">{group}</span>
            </li>
          ))}
        </ol>
        <div className="space-y-3">
          <CopyButton text={keys.recoveryKey} label="Copy করুন" />
          <p className="text-muted-foreground">
            কাগজে লিখে নিরাপদ জায়গায় রাখুন। Screenshot বা chat-এ রাখবেন না।
          </p>
          <Button className="w-full" onClick={() => setConfirming(true)}>
            লিখে রেখেছি
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <SetupHeader step={4} title="মিলিয়ে দেখি">
        <p>কাগজ দেখে এই দুটো ভাগ লিখুন।</p>
      </SetupHeader>
      <form method="post" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {asked.map((group, i) => (
            <div key={group} className="space-y-1.5">
              <Label htmlFor={`group-${i}`}>{toBanglaDigits(group + 1)} নম্বর ভাগ</Label>
              <Input
                id={`group-${i}`}
                data-group={group}
                value={answers[i]}
                onChange={(event) => setAnswers(answers.map((old, at) => (at === i ? event.target.value : old)))}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={5}
                className="text-center text-lg tracking-[0.15em] uppercase"
              />
            </div>
          ))}
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Save হচ্ছে…" : "Setup শেষ করুন"}
        </Button>
        <Button variant="ghost" className="w-full" disabled={pending} onClick={() => setConfirming(false)}>
          Key আবার দেখুন
        </Button>
      </form>
    </>
  );
}
