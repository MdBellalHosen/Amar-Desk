import { z } from "zod";

// What the server accepts from the browser. Strict: any extra field, such as a stray
// password, makes the whole request fail.

const wrappedKey = <T extends z.ZodType>(kdf_params: T) =>
  z.strictObject({
    salt: z.base64().min(22).max(64),
    kdf_params,
    wrapped_key: z.base64().length(64),
    iv: z.base64().length(16),
  });

export const masterKeySchema = wrappedKey(
  z.strictObject({
    kdf: z.literal("argon2id"),
    v: z.literal(1),
    memoryKiB: z.int().min(64 * 1024),
    iterations: z.int().min(3),
    parallelism: z.int().min(1).max(4),
  }),
);
export const recoveryKeySchema = wrappedKey(
  z.strictObject({ kdf: z.literal("hkdf-sha256"), v: z.literal(1) }),
);
export const passkeyKeySchema = wrappedKey(
  z.strictObject({
    kdf: z.literal("webauthn-prf-hkdf-sha256"),
    v: z.literal(1),
    credential_id: z.base64().min(16).max(1400),
    rp_id: z.string().min(1).max(253),
  }),
);
export const sealedTextSchema = (maxLength: number) =>
  z.strictObject({ ciphertext: z.base64().min(24).max(maxLength), iv: z.base64().length(16) });
