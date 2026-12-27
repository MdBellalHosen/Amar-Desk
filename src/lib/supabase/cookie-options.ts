import type { CookieOptions } from "@supabase/ssr";

/** PRD 6.2: page scripts can never read the session, so nothing in the browser talks to the database. */
export const hardened = (options: CookieOptions): CookieOptions => ({
  ...options,
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
});
