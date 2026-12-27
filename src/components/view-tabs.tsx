import Link from "next/link";
import { cn } from "@/lib/utils";

type View = { href: string; label: string; count?: number };

export function ViewTabs({ label, views, current }: { label: string; views: View[]; current: string }) {
  return (
    <nav aria-label={label} className="mb-5 flex gap-1.5 px-4 md:px-0">
      {views.map(({ href, label: text, count }) => (
        <Link
          key={href}
          href={href}
          scroll={false}
          aria-current={href === current ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border bg-card px-3 transition-colors",
            href === current && "border-primary bg-primary text-primary-foreground",
          )}
        >
          {text}
          {count ? <span className="tabular-nums">{count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
