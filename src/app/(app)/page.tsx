import { Check, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { listAuthenticators, requireAdmin } from "@/lib/auth/session";

const NEXT_MODULES = [
  "Dashboard",
  "Password Vault",
  "Documents",
  "Attendance",
  "Balance ও Analytics",
  "Tasks",
  "Notes",
  "Search ও Quick Add",
  "Backup",
  "Settings ও Activity Log",
];

export default async function HomePage() {
  await requireAdmin();
  const hasBackup = (await listAuthenticators()).length >= 2;
  const now = new Date();
  const inDhaka = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("bn-BD", { timeZone: "Asia/Dhaka", ...options }).format(now);

  return (
    <>
      <header className="mb-7 px-4 md:px-0">
        <p className="text-lg text-muted-foreground">{inDhaka({ weekday: "long" })}</p>
        <h1 className="text-4xl font-semibold">{inDhaka({ day: "numeric", month: "long" })}</h1>
      </header>

      <section aria-labelledby="security" className="mb-9">
        <h2 id="security" className="mb-2 px-4 text-xl font-semibold md:px-0">
          নিরাপত্তা
        </h2>
        <ul className="khata">
          <Done>2FA চালু আছে</Done>
          <Done>Vault-এর key তৈরি, শুধু master password বা recovery key দিয়ে খোলে</Done>
          {hasBackup ? (
            <Done>Backup authenticator আছে</Done>
          ) : (
            <li>
              <CircleAlert aria-hidden className="size-5.5 text-destructive" />
              <Link href="/setup/backup" className="flex h-full items-center justify-between gap-3">
                <span>
                  Backup authenticator নেই। ফোন হারালে login আটকে যাবে।
                  <span className="block font-medium text-primary">এখন যোগ করুন</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby="next" className="px-4 md:px-0">
        <h2 id="next" className="mb-2 text-xl font-semibold">
          Phase 1-এ যা আসবে
        </h2>
        <ul className="grid gap-x-8 gap-y-1 text-muted-foreground sm:grid-cols-2">
          {NEXT_MODULES.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Done({ children }: { children: string }) {
  return (
    <li>
      <Check aria-hidden className="size-5.5 text-primary" />
      <span>{children}</span>
    </li>
  );
}
