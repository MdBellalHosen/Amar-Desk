"use client";

import { ChevronRight, Smartphone } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { StrengthMeter } from "@/components/strength-meter";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { changeLoginPassword, removeAuthenticator, signOutOthers } from "@/features/auth/actions";
import { currentSubscription } from "@/features/notifications/browser";
import type { Factor } from "@/lib/auth/session";
import { isAcceptablePassword } from "@/lib/password-rules";

const thisDevice = async () => (await currentSubscription().catch(() => null))?.endpoint;

const FACTOR_NAMES: Record<string, string> = { Main: "প্রধান authenticator", Backup: "Backup authenticator" };

export function LoginPassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const { submit, error, setError, pending } = useSubmit(async (input: { current: string; next: string }) => changeLoginPassword({ ...input, endpoint: await thisDevice() }), () => {
    toast("Password বদলেছে, অন্য device থেকে logout হয়েছে");
    close();
  });
  function close() {
    setOpen(false);
    setCurrent("");
    setNext("");
    setRepeat("");
  }

  function check(event: FormEvent) {
    event.preventDefault();
    if (!isAcceptablePassword(next)) return setError("আরও লম্বা বা শক্ত password দিন।");
    if (next !== repeat) return setError("নতুন password দুই ঘরে এক নয়।");
    submit({ current, next });
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Login password বদলান
      </Button>
      <Sheet open={open} onOpenChange={(now) => (now ? setOpen(true) : close())}>
        <SheetContent title="Login password বদলান" description="Master password আলাদা জিনিস, সেটা Vault থেকে বদলাতে হয়। দুটো যেন এক না হয়।">
          <form method="post" onSubmit={check} className="mt-4 space-y-4">
            <PasswordField
              label="এখনকার password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
            />
            <PasswordField
              label="নতুন password"
              autoComplete="new-password"
              required
              value={next}
              onChange={(event) => setNext(event.target.value)}
              hint={<StrengthMeter password={next} />}
            />
            <PasswordField
              label="নতুনটা আবার লিখুন"
              autoComplete="new-password"
              required
              value={repeat}
              onChange={(event) => setRepeat(event.target.value)}
            />
            <FormError>{error}</FormError>
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "বদলানো হচ্ছে…" : "Password বদলান"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function OtherDevices() {
  const { submit, error, pending } = useSubmit(async () => signOutOthers({ endpoint: await thisDevice() }), () => toast("অন্য সব device থেকে logout হয়েছে"));
  return (
    <div>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => submit(undefined)}>
        অন্য সব device থেকে logout করুন
      </Button>
      <p className="mt-1.5 text-sm text-muted-foreground">যে device এখন খোলা আছে সেটা বন্ধ হতে সর্বোচ্চ ১ ঘণ্টা লাগতে পারে।</p>
      <FormError>{error}</FormError>
    </div>
  );
}

export function AuthenticatorList({ factors }: { factors: Factor[] }) {
  const [opened, setOpened] = useState<Factor>();
  const { submit, error, pending } = useSubmit(removeAuthenticator, () => {
    toast("Authenticator বাদ গেছে");
    setOpened(undefined);
  });
  return (
    <>
      <ul className="khata">
        {factors.map((factor) => (
          <li key={factor.id}>
            <Smartphone aria-hidden className="size-5.5 text-primary" />
            {factors.length > 1 ? (
              <button type="button" onClick={() => setOpened(factor)} className="flex items-center justify-between gap-3 text-left">
                {FACTOR_NAMES[factor.name] ?? factor.name}
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </button>
            ) : (
              <span>{FACTOR_NAMES[factor.name] ?? factor.name}</span>
            )}
          </li>
        ))}
        {factors.length < 2 && (
          <li>
            <span aria-hidden />
            <Link href="/setup/backup" className="flex items-center justify-between gap-3 font-medium text-primary">
              আরেকটা authenticator যোগ করুন
              <ChevronRight aria-hidden className="size-5 shrink-0" />
            </Link>
          </li>
        )}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title={FACTOR_NAMES[opened.name] ?? opened.name}>
            <div className="mt-4 space-y-3">
              <p className="text-muted-foreground">ফোন হারালে বা বদলালে এটা বাদ দিন। এরপর login করতে অন্যটার code লাগবে।</p>
              <FormError>{error}</FormError>
              <ConfirmButton
                label="এই authenticator বাদ দিন"
                question="অন্য authenticator-টা হাতের কাছে আছে তো?"
                confirm="আছে, বাদ দিন"
                disabled={pending}
                onConfirm={() => submit({ id: opened.id })}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
