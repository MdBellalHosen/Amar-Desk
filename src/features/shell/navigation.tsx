"use client";

import { House, type LucideIcon, Menu, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tab = { href: string; label: string; icon: LucideIcon; /** Pages that belong to this tab. */ also?: string[] };

const BEFORE: Tab[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/money", label: "Money", icon: Wallet, also: ["/analytics", "/budget", "/loans"] },
];
const AFTER: Tab[] = [
  { href: "/chat", label: "Chat", icon: MessageCircle },
  {
    href: "/more",
    label: "More",
    icon: Menu,
    also: [
      "/calendar",
      "/tasks",
      "/projects",
      "/bills",
      "/expiry",
      "/attendance",
      "/vault",
      "/documents",
      "/notes",
      "/backup",
      "/settings",
      "/search",
      "/goals",
      "/habits",
      "/journal",
      "/contacts",
      "/bookmarks",
      "/learning",
    ],
  },
];

/** Five tabs at the bottom of a phone. A sidebar from 768px up. */
export function Navigation({ quickAdd }: { quickAdd: ReactNode }) {
  return (
    <nav
      aria-label="প্রধান menu"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:border-t-0 md:border-r md:px-3 md:py-6"
    >
      <p className="mb-6 hidden px-3 text-xl font-semibold md:block">Amar Desk</p>
      <ul className="grid h-16 grid-cols-5 items-stretch md:flex md:h-auto md:flex-col md:gap-1">
        {BEFORE.map((tab) => (
          <TabLink key={tab.href} {...tab} />
        ))}
        <li className="grid place-items-center md:order-first md:mb-3 md:block">
          {quickAdd}
        </li>
        {AFTER.map((tab) => (
          <TabLink key={tab.href} {...tab} />
        ))}
      </ul>
    </nav>
  );
}

function TabLink({ href, label, icon: Icon, also = [] }: Tab) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : [href, ...also].some((page) => path.startsWith(page));
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-full flex-col items-center justify-center gap-0.5 text-[13px] leading-tight text-muted-foreground transition-colors md:h-11 md:flex-row md:justify-start md:gap-3 md:rounded-md md:px-3 md:text-base",
          "before:absolute before:inset-x-5 before:top-0 before:h-0.75 before:origin-center before:scale-x-0 before:rounded-b-full before:bg-primary before:transition-transform before:duration-200 md:before:hidden",
          active && "font-medium text-primary before:scale-x-100 md:bg-secondary md:text-foreground",
        )}
      >
        <Icon aria-hidden className="size-6 md:size-5" strokeWidth={active ? 2.25 : 1.75} />
        {label}
      </Link>
    </li>
  );
}
