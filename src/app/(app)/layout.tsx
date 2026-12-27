import type { ReactNode } from "react";
import { Navigation } from "@/features/shell/navigation";
import { requireAdmin } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="md:flex">
      <Navigation />
      <main className="mx-auto w-full max-w-3xl flex-1 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:px-6 md:py-10">
        {children}
      </main>
    </div>
  );
}
