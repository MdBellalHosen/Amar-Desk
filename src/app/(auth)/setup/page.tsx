import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { AddAuthenticator } from "@/features/auth/add-authenticator";
import { SetupHeader } from "@/features/auth/setup-steps";
import { SetupWizard } from "@/features/auth/setup-wizard";
import { getAccess, getSessionStatus, listAuthenticators } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Setup" };

export default async function SetupPage() {
  const access = await getAccess();
  if (access === "none") redirect("/login");

  if (access === "aal1") {
    if ((await listAuthenticators()).length > 0) redirect("/verify");
    return (
      <>
        <SetupHeader step={1} title="2FA চালু করুন">
          <p>এরপর login করতে password-এর সঙ্গে authenticator app-এর code লাগবে। এটা ছাড়া database কিছুই দেয় না।</p>
        </SetupHeader>
        <AddAuthenticator />
      </>
    );
  }

  const status = await getSessionStatus();
  if (!status.is_owner) return <NotOwner />;
  if (status.onboarding_done) redirect("/");
  return <SetupWizard passwordChanged={status.password_changed} />;
}

function NotOwner() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">এই account Admin নয়</h1>
      <p className="text-muted-foreground">
        নিজের account হলে README-র Supabase অংশের শেষ SQL-টা একবার চালান। সেটা আপনাকে একমাত্র Admin করে। তারপর এই page refresh করুন।
      </p>
      <form action={signOut}>
        <Button type="submit" variant="outline">Logout করুন</Button>
      </form>
    </div>
  );
}
