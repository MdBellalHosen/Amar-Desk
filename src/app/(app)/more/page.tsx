import {
  CalendarCheck,
  ChartColumn,
  ChevronRight,
  DatabaseBackup,
  FolderLock,
  KeyRound,
  ListChecks,
  Search,
  Settings,
  StickyNote,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "More" };

const MODULES = [
  { href: "/search", label: "খুঁজুন", icon: Search },
  { href: "/vault", label: "Password Vault", icon: KeyRound },
  { href: "/documents", label: "Documents", icon: FolderLock },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/notes", label: "Notes", icon: StickyNote },
  { href: "/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/backup", label: "Backup", icon: DatabaseBackup },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default async function MorePage() {
  await requireAdmin();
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
      <form action={signOut} className="px-4 md:px-0">
        <Button type="submit" variant="outline">
          Logout করুন
        </Button>
      </form>
    </>
  );
}
