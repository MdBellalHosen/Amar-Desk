import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { signOut } from "@/features/auth/actions";
import { LockScreen } from "@/features/lock/lock-screen";
import { CHALLENGE_HEADER, readLock, safePath } from "@/lib/auth/lock";

export const metadata: Metadata = { title: "Lock" };

/** src/proxy.ts sends every page here while the lock is closed, and gives the challenge. */
export default async function LockPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const [store, list, { to }] = await Promise.all([cookies(), headers(), searchParams]);
  const lock = readLock(store);
  const challenge = list.get(CHALLENGE_HEADER);
  return (
    <>
      <h1 className="text-2xl font-semibold">Amar Desk lock করা</h1>
      <p className="mt-1 mb-6 text-muted-foreground">খুলতে আপনার মুখ বা আঙুল লাগবে।</p>
      {lock && challenge && <LockScreen id={lock.id} challenge={challenge} to={safePath(to)} />}
      <form action={signOut} className="mt-3 text-center">
        <button type="submit" className="min-h-11 px-3 text-muted-foreground underline underline-offset-4">
          Password দিয়ে ঢুকুন
        </button>
      </form>
    </>
  );
}
