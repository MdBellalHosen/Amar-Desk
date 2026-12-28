import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { z } from "zod";
import { LEFT_COOKIE } from "./routes";

// The Face ID lock: opening the app on this device asks for a face or a finger, on top of the login.
// It is for someone who picks up the phone. The login stays what guards the data from everyone else,
// so signing in again with the password and 2FA always opens the lock too.
//
// The whole lock lives in cookies of the one browser where it was turned on.

/** The passkey that opens this device: its id and public key. */
export const LOCK_COOKIE = "app-lock";
/** There while the app is open. Every visit, and every minute on a visible page, makes it last this long again. */
export const OPEN_COOKIE = "app-open";
export const OPEN_SECONDS = 5 * 60;
export const CHALLENGE_COOKIE = "app-lock-challenge";
export const CHALLENGE_HEADER = "x-lock-challenge";

export const lockCookie = (maxAge: number) =>
  ({ httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge }) as const;

type Cookies = { get(name: string): { value: string } | undefined };
type CookieStore = { set(name: string, value: string, options: ReturnType<typeof lockCookie>): unknown; delete(name: string): unknown };
export const hasLock = (cookies: Cookies) => Boolean(cookies.get(LOCK_COOKIE)?.value);
/**
 * For a visit, having left the app is enough to close it. An action comes from a page that is still running,
 * and may be the one that saves a note on the way out, so it only needs the lock to have been open just now.
 */
export const isLocked = (cookies: Cookies, by: "visit" | "action") =>
  hasLock(cookies) && (!cookies.get(OPEN_COOKIE)?.value || (by === "visit" && Boolean(cookies.get(LEFT_COOKIE)?.value)));

export function openTheLock(store: CookieStore) {
  store.set(OPEN_COOKIE, "1", lockCookie(OPEN_SECONDS));
  store.delete(LEFT_COOKIE);
}

export const newChallenge = () => randomBytes(32).toString("base64url");

const base64url = z.string().regex(/^[\w-]+$/);
/** `key` is the SPKI form that AuthenticatorAttestationResponse.getPublicKey() gives. */
export const lockKey = z.object({ id: base64url.max(1400), key: base64url.max(1000) });
export type LockKey = z.infer<typeof lockKey>;

export function readLock(cookies: Cookies): LockKey | null {
  try {
    return lockKey.parse(JSON.parse(cookies.get(LOCK_COOKIE)?.value ?? ""));
  } catch {
    return null;
  }
}

export const answer = z.object({ client: base64url.max(4000), device: base64url.max(4000), signature: base64url.max(2000) });
export type Answer = z.infer<typeof answer>;

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest();
const PRESENT = 0x01;
const VERIFIED = 0x04; // a face, a finger or the passcode, not just a touch

/** The checks of WebAuthn section 7.2 that matter for one known passkey. */
export function isGoodAnswer({ client, device, signature }: Answer, { key }: LockKey, challenge: string, origin: string): boolean {
  try {
    const clientData = Buffer.from(client, "base64url");
    const said = JSON.parse(clientData.toString()) as { type?: string; challenge?: string; origin?: string };
    if (said.type !== "webauthn.get" || said.challenge !== challenge || said.origin !== origin) return false;

    const authenticator = Buffer.from(device, "base64url");
    if (!authenticator.subarray(0, 32).equals(sha256(new URL(origin).hostname))) return false;
    if ((authenticator[32] & PRESENT) === 0 || (authenticator[32] & VERIFIED) === 0) return false;

    const publicKey = createPublicKey({ key: Buffer.from(key, "base64url"), format: "der", type: "spki" });
    return verify("sha256", Buffer.concat([authenticator, sha256(clientData)]), publicKey, Buffer.from(signature, "base64url"));
  } catch {
    return false;
  }
}

/** Only a path on this site, so nobody can send the Admin elsewhere through /lock?to=… */
export function safePath(to: unknown): string {
  return typeof to === "string" && /^\/(?![/\\])[\w\-./?=&%]*$/.test(to) && !to.startsWith("/lock") ? to : "/";
}
