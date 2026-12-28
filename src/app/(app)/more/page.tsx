import {
  Bookmark,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  DatabaseBackup,
  FolderLock,
  Gauge,
  GraduationCap,
  HandCoins,
  KeyRound,
  ListChecks,
  type LucideIcon,
  NotebookPen,
  ReceiptText,
  Repeat,
  Search,
  Settings,
  SquareKanban,
  StickyNote,
  Target,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { LogoutButton } from "@/features/shell/logout-button";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "More" };

type Module = { href: string; label: string; icon: LucideIcon };

const GROUPS: { title: string; modules: Module[] }[] = [
  {
    title: "প্রতিদিন",
    modules: [
      { href: "/search", label: "খুঁজুন", icon: Search },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/tasks", label: "Tasks", icon: ListChecks },
      { href: "/projects", label: "Projects", icon: SquareKanban },
      { href: "/habits", label: "Habits", icon: Repeat },
      { href: "/attendance", label: "Attendance", icon: CalendarCheck },
      { href: "/learning", label: "Learning", icon: GraduationCap },
      { href: "/goals", label: "Goals", icon: Target },
    ],
  },
  {
    title: "টাকা",
    modules: [
      { href: "/budget", label: "Budget", icon: Gauge },
      { href: "/bills", label: "Bills", icon: ReceiptText },
      { href: "/loans", label: "দেনা-পাওনা", icon: HandCoins },
      { href: "/analytics", label: "Analytics", icon: ChartColumn },
    ],
  },
  {
    title: "তথ্য",
    modules: [
      { href: "/notes", label: "Notes", icon: StickyNote },
      { href: "/documents", label: "Documents", icon: FolderLock },
      { href: "/expiry", label: "মেয়াদ", icon: CalendarClock },
      { href: "/contacts", label: "Contacts", icon: UserRound },
      { href: "/bookmarks", label: "Bookmarks", icon: Bookmark },
    ],
  },
  {
    title: "Vault-এর চাবিতে বন্ধ",
    modules: [
      { href: "/vault", label: "Password Vault", icon: KeyRound },
      { href: "/journal", label: "Journal", icon: NotebookPen },
    ],
  },
  {
    title: "App",
    modules: [
      { href: "/backup", label: "Backup", icon: DatabaseBackup },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

export default async function MorePage() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="More" />
      <nav aria-label="Module" className="mb-9 space-y-7">
        {GROUPS.map(({ title, modules }) => (
          <section key={title} aria-label={title}>
            <h2 className="mb-1.5 px-4 font-medium text-muted-foreground md:px-0">{title}</h2>
            <ul className="khata">
              {modules.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Icon aria-hidden className="size-5.5 text-primary" />
                  <Link href={href} className="flex items-center justify-between gap-3">
                    {label}
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="px-4 md:px-0">
        <LogoutButton />
      </div>
    </>
  );
}
