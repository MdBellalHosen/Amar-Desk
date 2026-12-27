import type { ReactNode } from "react";

/** The closed khata: green cover, darker spine, and a name plate that holds the form. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-cover">
      <div aria-hidden className="w-5 shrink-0 bg-cover-spine sm:w-12" />
      <main className="flex flex-1 flex-col items-center px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:justify-center">
        <div className="page-enter w-full max-w-md rounded-sm bg-card p-1.5 text-card-foreground">
          <div className="rounded-[2px] border-2 border-double border-cover/45 px-5 py-7 sm:px-8 dark:border-primary/40">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
