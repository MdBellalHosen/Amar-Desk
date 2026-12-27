import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** Needed on an iPhone: an installed app has no browser back button. */
export function BackLink({ href }: { href: string }) {
  return (
    <Link href={href} className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 font-medium text-primary">
      <ChevronLeft aria-hidden className="size-5" />
      ফিরে যান
    </Link>
  );
}

export function PageTitle({ title, back, children }: { title: string; back?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 px-4 md:px-0">
      {back && <BackLink href={back} />}
      <h1 className="text-3xl font-semibold">{title}</h1>
      {children && <p className="mt-1 text-muted-foreground">{children}</p>}
    </header>
  );
}
