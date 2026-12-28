import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Toaster } from "@/components/toast";
import { getPlaces, getTodaySlots } from "@/features/attendance/queries";
import { LockWatcher } from "@/features/lock/lock-watcher";
import { getMoneyChoices, recurringIsDue } from "@/features/money/queries";
import { RecurringPoster } from "@/features/money/recurring-poster";
import { KeepAddress } from "@/features/notifications/keep-address";
import { getProjects } from "@/features/projects/queries";
import { Navigation } from "@/features/shell/navigation";
import { QuickAdd } from "@/features/shell/quick-add";
import { VaultProvider } from "@/features/vault/vault-provider";
import { hasLock } from "@/lib/auth/lock";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  const [money, slots, places, recurringDue, projects] = await Promise.all([
    getMoneyChoices(),
    getTodaySlots(),
    getPlaces(),
    recurringIsDue(),
    getProjects(),
  ]);
  const locks = hasLock(await cookies());
  const hasPlaces = places.some((place) => !place.archived_at);
  return (
    <VaultProvider>
      <div className="md:flex">
        <Navigation
          quickAdd={<QuickAdd money={money} slots={slots} hasPlaces={hasPlaces} projects={projects} today={todayInDhaka()} />}
        />
        <main className="mx-auto w-full max-w-3xl flex-1 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:px-6 md:py-10">
          {children}
        </main>
        <Toaster />
        {recurringDue && <RecurringPoster />}
        <KeepAddress />
        {locks && <LockWatcher />}
      </div>
    </VaultProvider>
  );
}
