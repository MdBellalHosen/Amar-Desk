import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/page-title";
import { ActivityList } from "@/features/activity/activity-list";
import { getActivity } from "@/features/activity/queries";
import { LockSwitch } from "@/features/lock/lock-switch";
import { NotificationSwitch } from "@/features/notifications/notification-switch";
import { AuthenticatorList, LoginPassword, OtherDevices } from "@/features/settings/security-forms";
import { ThemePicker } from "@/features/shell/theme-picker";
import { hasLock } from "@/lib/auth/lock";
import { listAuthenticators, requireAdmin } from "@/lib/auth/session";
import { asTheme, THEME_COOKIE } from "@/lib/theme";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const [factors, activity, store] = await Promise.all([listAuthenticators(), getActivity(5), cookies()]);

  return (
    <>
      <PageTitle title="Settings" back="/more" />
      <Section id="theme" title="Theme" inset>
        <ThemePicker current={asTheme(store.get(THEME_COOKIE)?.value)} />
      </Section>
      <Section id="notifications" title="Notification" inset>
        <NotificationSwitch />
      </Section>
      <Section id="lock" title="Face ID lock" inset>
        <LockSwitch on={hasLock(store)} />
      </Section>
      <Section id="ai" title="AI Chat" inset>
        <p className="text-muted-foreground">AI আপনার কোন data দেখতে পারবে, শুধু আপনি ঠিক করেন।</p>
        <Link href="/chat/access" className="inline-flex min-h-11 items-center font-medium text-primary">
          বেছে নিন
        </Link>
      </Section>
      <Section id="authenticators" title="2FA authenticator">
        <AuthenticatorList factors={factors} />
      </Section>
      <Section id="login" title="Login" inset>
        <div className="space-y-4">
          <LoginPassword />
          <OtherDevices />
        </div>
      </Section>
      <Section id="activity" title="Activity Log">
        <p className="mb-2 px-4 text-muted-foreground md:px-0">অচেনা device বা সময় দেখলে login password বদলে নিন।</p>
        <ActivityList items={activity} />
        <Link href="/settings/activity" className="inline-flex min-h-11 items-center px-4 font-medium text-primary md:px-0">
          সব দেখুন
        </Link>
      </Section>
    </>
  );
}

function Section({ id, title, inset, children }: { id: string; title: string; inset?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={inset ? "mb-9 px-4 md:px-0" : "mb-9"}>
      <h2 id={id} className={inset ? "mb-2 text-xl font-semibold" : "mb-2 px-4 text-xl font-semibold md:px-0"}>
        {title}
      </h2>
      {children}
    </section>
  );
}
