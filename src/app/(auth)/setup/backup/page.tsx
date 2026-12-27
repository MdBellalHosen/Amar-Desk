import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AddAuthenticator } from "@/features/auth/add-authenticator";
import { listAuthenticators, requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Backup authenticator" };

export default async function BackupAuthenticatorPage() {
  await requireAdmin();
  if ((await listAuthenticators()).length >= 2) redirect("/settings");
  return (
    <>
      <h1 className="text-2xl font-semibold">Backup authenticator যোগ করুন</h1>
      <p className="mt-1 mb-6 text-muted-foreground">
        ফোন হারালে এটা দিয়ে login করবেন। আরেকটা ফোন, tablet বা অন্য কোনো authenticator app-এ যোগ করুন।
      </p>
      <AddAuthenticator purpose="backup" />
      <Button asChild variant="ghost" className="mt-2 w-full">
        <Link href="/">পরে করব</Link>
      </Button>
    </>
  );
}
