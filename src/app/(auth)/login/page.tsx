import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Login" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">Amar Desk</h1>
      <LoginForm />
    </>
  );
}
