"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { logActivity } from "@/features/activity/log";
import { openTheLock } from "@/lib/auth/lock";
import { getAccess, getSessionStatus, listAuthenticators, requireAal2, requireAdmin } from "@/lib/auth/session";
import { masterKeySchema, recoveryKeySchema } from "@/lib/crypto/wrapped-key-schema";
import { toLatinDigits } from "@/lib/digits";
import { isAcceptablePassword } from "@/lib/password-rules";
import { supabaseEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { asTheme, THEME_COOKIE } from "@/lib/theme";

// Never log anything here: these actions handle passwords and codes.

export type FormState = { error?: string };

type AuthFailure = { code?: string; status?: number; name?: string };

/** Problems that are not about what the Admin typed. Null when the input itself was wrong. */
function serviceProblem(error: AuthFailure): string | null {
  if (error.status === 429 || error.code?.startsWith("over_")) {
    return "অল্প সময়ে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।";
  }
  if (!error.status || error.status >= 500) {
    return "Login server-এ পৌঁছানো যাচ্ছে না। Internet দেখুন, তারপর আবার চেষ্টা করুন।";
  }
  return null;
}

const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  // One message for a wrong email, a wrong password and an unknown account (PRD 6.2).
  const wrong = { error: "Email বা password মেলেনি।" };
  const input = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!input.success) return wrong;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) return { error: serviceProblem(error) ?? wrong.error };
  redirect("/verify");
}

const codeInput = z.object({
  factorId: z.uuid(),
  code: z.string().transform((text) => toLatinDigits(text).replace(/\s/g, "")).pipe(z.string().regex(/^\d{6}$/)),
});

async function checkCode(form: FormData): Promise<FormState> {
  const input = codeInput.safeParse({ factorId: form.get("factorId"), code: form.get("code") });
  if (!input.success) return { error: "৬ সংখ্যার code দিন।" };

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify(input.data);
  if (!error) return {};
  return {
    error:
      serviceProblem(error) ??
      "Code মেলেনি। App-এ এখন যে code দেখাচ্ছে সেটা দিন। বারবার না মিললে ফোনের সময় automatic আছে কি না দেখুন।",
  };
}

/** The second half of every login. */
export async function verifyLogin(_state: FormState, form: FormData): Promise<FormState> {
  if ((await getAccess()) === "none") redirect("/login");
  const result = await checkCode(form);
  if (result.error) return result;
  // Password and 2FA prove more than a face, so they open the Face ID lock as well.
  openTheLock(await cookies());

  // Bring this device's theme in line with the saved one.
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("theme").maybeSingle();
  if (data) await rememberTheme(data.theme);
  await logActivity("login");
  redirect("/");
}

/** Confirms a newly added authenticator, during setup or later. */
export async function confirmAuthenticator(_state: FormState, form: FormData): Promise<FormState> {
  if ((await getAccess()) === "none") redirect("/login");
  const result = await checkCode(form);
  if (result.error) return result;
  if (form.get("purpose") !== "backup") redirect("/setup");
  await logActivity("authenticator_added");
  redirect("/settings");
}

export type Enrollment = { factorId: string; qr: string; secret: string; uri: string };

export async function startAuthenticator(): Promise<Enrollment | { error: string }> {
  const access = await getAccess();
  if (access === "none") redirect("/login");

  const verified = await listAuthenticators();
  if (verified.length > 0 && access !== "aal2") redirect("/verify");
  if (verified.length >= 2) return { error: "দুটো authenticator আগে থেকেই আছে।" };

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  // A QR code that was shown but never confirmed is thrown away.
  for (const factor of factors?.all ?? []) {
    if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Amar Desk",
    friendlyName: verified.some((factor) => factor.name === "Main") ? "Backup" : "Main",
  });
  if (error) {
    return {
      error:
        serviceProblem(error) ??
        "QR code বানানো গেল না। Supabase-এর Authentication → Multi-Factor-এ TOTP চালু আছে কি না দেখুন।",
    };
  }
  return {
    factorId: data.id,
    qr: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

export type PasswordResult = { ok: true } | { ok: false; error: string; needsCurrent?: boolean };

export async function changeSetupPassword(password: string, current?: string): Promise<PasswordResult> {
  await requireAal2();
  const status = await getSessionStatus();
  if (!status.is_owner || status.onboarding_done) redirect("/setup");
  if (typeof password !== "string" || password.length > 200 || !isAcceptablePassword(password)) {
    return { ok: false, error: "আরও শক্ত password দিন।" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password,
    ...(typeof current === "string" && current ? { current_password: current } : {}),
  });

  if (error?.code === "same_password") {
    // Reopening the wizard after this step: the same new password is fine, the temporary one is not.
    if (status.password_changed) return { ok: true };
    return { ok: false, error: "এটা temporary password-টাই। নতুন একটা দিন।" };
  }
  if (error) {
    if (/current.?password/i.test(`${error.code} ${error.message}`)) {
      return { ok: false, needsCurrent: true, error: "এখনকার password-টাও দিন, তারপর আবার চাপুন।" };
    }
    if (error.code === "weak_password") {
      return { ok: false, error: "Supabase এই password দুর্বল বলছে। অন্য একটা দিন।" };
    }
    return { ok: false, error: serviceProblem(error) ?? "Password বদলানো গেল না। আবার login করে চেষ্টা করুন।" };
  }

  const { error: saveError } = await supabase
    .from("settings")
    .upsert({ password_changed_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (saveError) {
    return { ok: false, error: "Password বদলেছে, কিন্তু অগ্রগতি save হয়নি। একই password দিয়ে আবার চাপুন।" };
  }
  return { ok: true };
}

const onboardingKeys = z.strictObject({ master: masterKeySchema, recovery: recoveryKeySchema });

/** Takes only wrapped keys. The strict schema refuses anything else, such as a stray password. */
export async function saveVaultKeys(input: z.input<typeof onboardingKeys>): Promise<FormState> {
  await requireAal2();
  const keys = onboardingKeys.safeParse(input);
  if (!keys.success) return { error: "Key ঠিকমতো তৈরি হয়নি। Page refresh করে আবার চেষ্টা করুন।" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_onboarding", {
    master_key: keys.data.master,
    recovery_key: keys.data.recovery,
  });
  if (error) return { error: "Save হয়নি। Internet দেখে আবার চাপুন।" };
  await logActivity("setup_finished");
  return {};
}

/** Later password changes. The current password is asked again, so an unlocked phone is not enough. */
export async function changeLoginPassword(input: {
  current: string;
  next: string;
  endpoint?: string;
}): Promise<FormState> {
  await requireAdmin();
  const { current, next } = input;
  if (typeof next !== "string" || next.length > 200 || !isAcceptablePassword(next)) {
    return { error: "আরও শক্ত password দিন।" };
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const env = supabaseEnv()!;
  // A separate client: checking the password must not touch this session.
  const checker = createPlainClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: wrong } = await checker.auth.signInWithPassword({
    email: String(data?.claims.email),
    password: String(current),
  });
  if (wrong) return { error: serviceProblem(wrong) ?? "এখনকার password মেলেনি।" };
  await checker.auth.signOut({ scope: "local" });

  const { error } = await supabase.auth.updateUser({ password: next, current_password: String(current) });
  if (error?.code === "same_password") return { error: "নতুন password আগেরটার মতোই। অন্য একটা দিন।" };
  if (error?.code === "weak_password") return { error: "Supabase এই password দুর্বল বলছে। অন্য একটা দিন।" };
  if (error) return { error: serviceProblem(error) ?? "Password বদলানো গেল না। আবার চেষ্টা করুন।" };
  await supabase.auth.signOut({ scope: "others" });
  await forgetOtherDevices(input.endpoint);
  await logActivity("login_password_changed");
  return {};
}

/** A lost phone should not go on showing reminders. `keep` is this device's own address, if it has one. */
async function forgetOtherDevices(keep?: string) {
  const supabase = await createClient();
  const devices = supabase.from("push_subscriptions").delete();
  await (typeof keep === "string" ? devices.neq("endpoint", keep) : devices.not("id", "is", null));
}

export async function signOutOthers(input: { endpoint?: string }): Promise<FormState> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "হয়নি। আবার চেষ্টা করুন।" };
  await forgetOtherDevices(input.endpoint);
  await logActivity("others_signed_out");
  revalidatePath("/settings");
  return {};
}

/** One authenticator always stays: without any, the database would give nothing to anyone. */
export async function removeAuthenticator(input: { id: string }): Promise<FormState> {
  await requireAdmin();
  const verified = await listAuthenticators();
  if (verified.length < 2 || !verified.some((factor) => factor.id === input.id)) {
    return { error: "শেষ authenticator বাদ দেওয়া যায় না। আগে আরেকটা যোগ করুন।" };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId: input.id });
  if (error) return { error: serviceProblem(error) ?? "বাদ দেওয়া গেল না। আবার চেষ্টা করুন।" };
  await logActivity("authenticator_removed");
  revalidatePath("/settings");
  return {};
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

async function rememberTheme(value: unknown) {
  (await cookies()).set(THEME_COOKIE, asTheme(value), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function saveTheme(value: string) {
  await requireAal2();
  const theme = asTheme(value);
  await rememberTheme(theme);
  const supabase = await createClient();
  await supabase.from("settings").upsert({ theme }, { onConflict: "user_id" });
}
