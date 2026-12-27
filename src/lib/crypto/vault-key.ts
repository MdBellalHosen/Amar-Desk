import { importAesKey, open, seal } from "./aead";
import { type Bytes, fromBase64, randomBytes, toBase64 } from "./bytes";
import {
  ARGON2_PARAMS,
  type Argon2Params,
  HKDF_PARAMS,
  type HkdfParams,
  keyFromMasterPassword,
  keyFromRecoveryBytes,
} from "./kdf";
import { createRecoveryBytes, formatRecoveryKey, parseRecoveryKey } from "./recovery-key";

// Browser only. The master password, recovery key and Vault Key never leave this device.
//
//   master password --Argon2id--> KEK --unwrap--> Vault Key
//   recovery key    --HKDF------> KEK --unwrap--> the same Vault Key

export type WrappedKey<Params = Argon2Params | HkdfParams> = {
  salt: string;
  kdf_params: Params;
  wrapped_key: string;
  iv: string;
};

const contextFor = (type: "master" | "recovery") => `amar-desk/vault-key/v1/${type}`;

async function wrap<Params>(
  kek: CryptoKey,
  vaultKey: Bytes,
  type: "master" | "recovery",
  salt: Bytes,
  kdf_params: Params,
): Promise<WrappedKey<Params>> {
  const { ciphertext, iv } = await seal(kek, vaultKey, contextFor(type));
  return { salt: toBase64(salt), kdf_params, wrapped_key: toBase64(ciphertext), iv: toBase64(iv) };
}

async function unwrap(kek: CryptoKey, wrapped: WrappedKey<unknown>, type: "master" | "recovery") {
  const sealed = { ciphertext: fromBase64(wrapped.wrapped_key), iv: fromBase64(wrapped.iv) };
  const raw = await open(kek, sealed, contextFor(type));
  const key = await importAesKey(raw);
  raw.fill(0);
  return key;
}

/** Makes a new random Vault Key and wraps it twice. Only `master` and `recovery` may be sent out. */
export async function createVaultKeys(masterPassword: string) {
  const vaultKey = randomBytes(32);
  const recoveryBytes = createRecoveryBytes();
  const masterSalt = randomBytes(16);
  const recoverySalt = randomBytes(32);

  const master = await wrap(
    await keyFromMasterPassword(masterPassword, masterSalt, ARGON2_PARAMS),
    vaultKey,
    "master",
    masterSalt,
    ARGON2_PARAMS,
  );
  const recovery = await wrap(
    await keyFromRecoveryBytes(recoveryBytes, recoverySalt),
    vaultKey,
    "recovery",
    recoverySalt,
    HKDF_PARAMS,
  );
  const recoveryKey = await formatRecoveryKey(recoveryBytes);

  vaultKey.fill(0);
  recoveryBytes.fill(0);
  return { master, recovery, recoveryKey };
}

/** Rejects when the master password is wrong or the stored key was changed. */
export async function unlockWithMasterPassword(password: string, wrapped: WrappedKey<Argon2Params>) {
  const kek = await keyFromMasterPassword(password, fromBase64(wrapped.salt), wrapped.kdf_params);
  return unwrap(kek, wrapped, "master");
}

/** Rejects when the recovery key is mistyped, wrong, or the stored key was changed. */
export async function unlockWithRecoveryKey(text: string, wrapped: WrappedKey<HkdfParams>) {
  const recovery = await parseRecoveryKey(text);
  if (!recovery) throw new Error("Recovery key is not valid");
  const kek = await keyFromRecoveryBytes(recovery, fromBase64(wrapped.salt));
  return unwrap(kek, wrapped, "recovery");
}
