import type { ReactNode } from "react";

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 px-4 md:px-0">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {children && <p className="mt-1 text-muted-foreground">{children}</p>}
    </header>
  );
}
