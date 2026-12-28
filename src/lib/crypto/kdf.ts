import { importAesKey } from "./aead";
import { type Bytes, utf8 } from "./bytes";

export type Argon2Params = {
  kdf: "argon2id";
  v: 1;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
};
export type HkdfParams = { kdf: "hkdf-sha256"; v: 1 };
export type PasskeyParams = {
  kdf: "webauthn-prf-hkdf-sha256";
  v: 1;
  /** Which passkey, and the web address it belongs to. Neither is a secret. */
  credential_id: string;
  rp_id: string;
};

/** PRD 6.4. Saved next to each key, so it can be raised later without locking anyone out. */
export const ARGON2_PARAMS: Argon2Params = {
  kdf: "argon2id",
  v: 1,
  memoryKiB: 64 * 1024,
  iterations: 3,
  parallelism: 1,
};
export const HKDF_PARAMS: HkdfParams = { kdf: "hkdf-sha256", v: 1 };

/** Bangla keyboards can type the same letter in different byte forms. NFKC makes them equal. */
export const normalizePassword = (password: string) => password.normalize("NFKC");

export async function keyFromMasterPassword(password: string, salt: Bytes, params: Argon2Params) {
  // The database is not trusted: weakened parameters must not reach the KDF.
  if (params.kdf !== "argon2id" || params.memoryKiB < 19 * 1024 || params.iterations < 2) {
    throw new Error("Unsafe Argon2id parameters");
  }
  const { argon2id } = await import("hash-wasm"); // loaded only when needed
  const raw = await argon2id({
    password: utf8(normalizePassword(password)),
    salt,
    memorySize: params.memoryKiB,
    iterations: params.iterations,
    parallelism: params.parallelism,
    hashLength: 32,
    outputType: "binary",
  });
  return importAesKey(new Uint8Array(raw));
}

async function hkdf(secret: Bytes, salt: Bytes, info: string) {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const raw = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: utf8(info) }, base, 256);
  return importAesKey(new Uint8Array(raw));
}

export const keyFromRecoveryBytes = (recovery: Bytes, salt: Bytes) => hkdf(recovery, salt, "amar-desk/recovery-key/v1");

/** `secret` is what the passkey gives after Face ID (WebAuthn PRF): 32 bytes only that passkey can make. */
export const keyFromPasskeySecret = (secret: Bytes, salt: Bytes) => hkdf(secret, salt, "amar-desk/passkey/v1");
