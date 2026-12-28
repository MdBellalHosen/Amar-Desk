import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isLocked } from "./lock";
import type { Access } from "./routes";

export const getAccess = cache(async (): Promise<Access> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return "none";
  if (data.claims.aal !== "aal2") return "aal1";
  // Having just left the app closes it for visits only, and src/proxy.ts sees those first.
  return isLocked(await cookies(), "action") ? "locked" : "aal2";
});

export type SessionStatus = {
  is_owner: boolean;
  password_changed: boolean;
  onboarding_done: boolean;
};

export const getSessionStatus = cache(async (): Promise<SessionStatus> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("session_status").single<SessionStatus>();
  if (error) throw new Error("Database is not reachable", { cause: error });
  return data;
});

/** Password and 2FA are done. Use in every action that writes. */
export async function requireAal2() {
  const access = await getAccess();
  if (access === "none") redirect("/login");
  if (access === "aal1") redirect("/verify");
  if (access === "locked") redirect("/lock");
}

/** The one Admin, with 2FA, after setup. Call it in every page under (app): layouts do not rerun. */
export async function requireAdmin() {
  await requireAal2();
  const status = await getSessionStatus();
  if (!status.is_owner || !status.onboarding_done) redirect("/setup");
}

export type Factor = { id: string; name: string };

/** Authenticator apps that finished setup, oldest first. */
export const listAuthenticators = cache(async (): Promise<Factor[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error("Login service is not reachable", { cause: error });
  return data.totp
    .toSorted((a, b) => a.created_at.localeCompare(b.created_at))
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || "Authenticator" }));
});
