import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CodeForm } from "@/components/code-form";
import { signOut, verifyLogin } from "@/features/auth/actions";
import { getAccess, listAuthenticators } from "@/lib/auth/session";

export const metadata: Metadata = { title: "2FA" };

export default async function VerifyPage() {
  const access = await getAccess();
  if (access === "none") redirect("/login");
  if (access === "aal2") redirect("/");
  const factors = await listAuthenticators();
  if (factors.length === 0) redirect("/setup");

  return (
    <>
      <h1 className="text-2xl font-semibold">2FA code দিন</h1>
      <p className="mt-1 mb-6 text-muted-foreground">Authenticator app-এ Amar Desk-এর পাশে code দেখাচ্ছে।</p>
      <CodeForm action={verifyLogin} factors={factors} button="খুলুন" autoFocus />
      <form action={signOut} className="mt-3 text-center">
        <button type="submit" className="min-h-11 px-3 text-muted-foreground underline underline-offset-4">
          অন্যভাবে login করুন
        </button>
      </form>
    </>
  );
}
