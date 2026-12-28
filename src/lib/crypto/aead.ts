import { type Bytes, randomBytes, utf8 } from "./bytes";

// AES-256-GCM through Web Crypto. A new random 96-bit IV for every call (PRD 6.4).

export type Sealed = { ciphertext: Bytes; iv: Bytes };

/** Imports a raw 256-bit key that page code can use but never read back. */
export function importAesKey(raw: Bytes): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error("AES key must be 32 bytes");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** `context` is authenticated but not encrypted. Opening with a different context fails. */
export async function seal(key: CryptoKey, plaintext: Bytes, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8(context), tagLength: 128 },
    key,
    plaintext,
  );
  return { ciphertext: new Uint8Array(ciphertext), iv };
}

/** Throws if the key, the context or a single byte is wrong. */
export async function open(key: CryptoKey, sealed: Sealed, context: string): Promise<Bytes> {
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.iv, additionalData: utf8(context), tagLength: 128 },
    key,
    sealed.ciphertext,
  );
  return new Uint8Array(plaintext);
}

/** Web Crypto reports a wrong key this way. Anything else is a real problem, not a wrong password. */
export const isWrongKey = (error: unknown) => error instanceof DOMException && error.name === "OperationError";
