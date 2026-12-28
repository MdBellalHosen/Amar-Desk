import { type CookieOptions, createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import {
  CHALLENGE_COOKIE,
  CHALLENGE_HEADER,
  hasLock,
  isLocked,
  lockCookie,
  newChallenge,
  OPEN_COOKIE,
  OPEN_SECONDS,
} from "@/lib/auth/lock";
import { type Access, redirectFor } from "@/lib/auth/routes";
import { contentSecurityPolicy } from "@/lib/csp";
import { supabaseEnv } from "@/lib/env";
import { hardened } from "@/lib/supabase/cookie-options";

// Runs before every page: refreshes the session, sends visitors to the right screen, sets the CSP.
// This is the first check, not the only one. Pages check again, and the database has the last word.
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  if (!env) {
    return new NextResponse(
      "NEXT_PUBLIC_SUPABASE_URL ও NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY বসানো নেই। README-র Environment variables অংশ দেখুন।",
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  const refreshed: { name: string; value: string; options: CookieOptions }[] = [];
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        for (const cookie of list) {
          request.cookies.set(cookie.name, cookie.value);
          refreshed.push(cookie);
        }
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = !data?.claims ? "none" : data.claims.aal === "aal2" ? "aal2" : "aal1";
  const isAction = request.method === "POST" && request.headers.has("next-action");
  const locked = isLocked(request.cookies, request.method === "GET" ? "visit" : "action");
  const access: Access = signedIn === "aal2" && locked ? "locked" : signedIn;

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, {
    dev: process.env.NODE_ENV === "development",
    supabaseUrl: env.url,
    https: (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https"),
  });

  // Server actions check the session themselves and redirect in a way the page can follow.
  const target = isAction ? null : redirectFor(request.nextUrl.pathname, access);

  const challenge = access === "locked" && !target && !isAction ? newChallenge() : null;
  let response: NextResponse;
  if (target) {
    response = NextResponse.redirect(new URL(target, request.url), 303);
  } else {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("content-security-policy", csp);
    headers.delete(CHALLENGE_HEADER);
    if (challenge) headers.set(CHALLENGE_HEADER, challenge);
    response = NextResponse.next({ request: { headers } });
  }

  response.headers.set("content-security-policy", csp);
  response.headers.set("cache-control", "private, no-store");
  for (const { name, value, options } of refreshed) {
    response.cookies.set(name, value, hardened(options));
  }
  if (challenge) response.cookies.set(CHALLENGE_COOKIE, challenge, lockCookie(OPEN_SECONDS));
  // Actions may close or remove the lock themselves, so only a visit keeps it open.
  if (access === "aal2" && !isAction && hasLock(request.cookies)) response.cookies.set(OPEN_COOKIE, "1", lockCookie(OPEN_SECONDS));
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icons/|pdfjs/|sw\\.js$|offline\\.html$|api/cron$|manifest\\.webmanifest$|favicon\\.ico$).*)",
  ],
};
