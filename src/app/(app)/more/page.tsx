import { CalendarCheck, ChevronRight, FolderLock, KeyRound, ListChecks, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { ThemePicker } from "@/features/shell/theme-picker";
import { listAuthenticators, requireAdmin } from "@/lib/auth/session";
import { asTheme, THEME_COOKIE } from "@/lib/theme";

export const metadata: Metadata = { title: "More" };

const MODULES = [
  { href: "/vault", label: "Password Vault", icon: KeyRound },
  { href: "/documents", label: "Documents", icon: FolderLock },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck },
];

export default async function MorePage() {
  await requireAdmin();
  const authenticators = await listAuthenticators();
  const theme = asTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <>
      <PageTitle title="More" />

      <nav aria-label="Module" className="mb-9">
        <ul className="khata">
          {MODULES.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Icon aria-hidden className="size-5.5 text-primary" />
              <Link href={href} className="flex items-center justify-between gap-3">
                {label}
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="theme" className="mb-9 px-4 md:px-0">
        <h2 id="theme" className="mb-2 text-xl font-semibold">Theme</h2>
        <ThemePicker current={theme} />
      </section>

      <section aria-labelledby="authenticators" className="mb-9">
        <h2 id="authenticators" className="mb-2 px-4 text-xl font-semibold md:px-0">2FA authenticator</h2>
        <ul className="khata">
          {authenticators.map((factor, index) => (
            <li key={factor.id}>
              <Smartphone aria-hidden className="size-5.5 text-primary" />
              <span>{index === 0 ? "প্রধান authenticator" : "Backup authenticator"}</span>
            </li>
          ))}
          {authenticators.length < 2 && (
            <li>
              <span aria-hidden />
              <Link href="/setup/backup" className="flex h-full items-center justify-between gap-3 font-medium text-primary">
                Backup authenticator যোগ করুন
                <ChevronRight aria-hidden className="size-5 shrink-0" />
              </Link>
            </li>
          )}
        </ul>
      </section>

      <form action={signOut} className="px-4 md:px-0">
        <Button type="submit" variant="outline">Logout করুন</Button>
      </form>
    </>
  );
}
