import { importAesKey, open, seal } from "./aead";
import { type Bytes, fromBase64, randomBytes, toBase64 } from "./bytes";
import {
  ARGON2_PARAMS,
  type Argon2Params,
  HKDF_PARAMS,
  type HkdfParams,
  keyFromMasterPassword,
  keyFromPasskeySecret,
  keyFromRecoveryBytes,
  type PasskeyParams,
} from "./kdf";
import { createRecoveryBytes, formatRecoveryKey, parseRecoveryKey } from "./recovery-key";

// Browser only. The master password, recovery key and Vault Key never leave this device.
//
//   master password --Argon2id--> KEK --unwrap--> Vault Key
//   recovery key    --HKDF------> KEK --unwrap--> the same Vault Key
//   passkey secret  --HKDF------> KEK --unwrap--> the same Vault Key

export type WrappedKey<Params = Argon2Params | HkdfParams | PasskeyParams> = {
  salt: string;
  kdf_params: Params;
  wrapped_key: string;
  iv: string;
};
export type MasterKey = WrappedKey<Argon2Params>;
export type RecoveryKey = WrappedKey<HkdfParams>;
export type PasskeyKey = WrappedKey<PasskeyParams>;

type KeyType = "master" | "recovery" | "passkey";
const contextFor = (type: KeyType) => `amar-desk/vault-key/v1/${type}`;

async function wrap<Params>(
  kek: CryptoKey,
  vaultKey: Bytes,
  type: KeyType,
  salt: Bytes,
  kdf_params: Params,
): Promise<WrappedKey<Params>> {
  const { ciphertext, iv } = await seal(kek, vaultKey, contextFor(type));
  return { salt: toBase64(salt), kdf_params, wrapped_key: toBase64(ciphertext), iv: toBase64(iv) };
}

const unwrap = (kek: CryptoKey, wrapped: WrappedKey<unknown>, type: KeyType) =>
  open(
    kek,
    { ciphertext: fromBase64(wrapped.wrapped_key), iv: fromBase64(wrapped.iv) },
    contextFor(type),
  );

/** Hands the raw Vault Key to `work` for as long as it runs, then wipes it. */
async function withRawKey<T>(raw: Promise<Bytes>, work: (raw: Bytes) => Promise<T>): Promise<T> {
  const bytes = await raw;
  try {
    return await work(bytes);
  } finally {
    bytes.fill(0);
  }
}

async function wrapForMaster(vaultKey: Bytes, password: string): Promise<MasterKey> {
  const salt = randomBytes(16);
  const kek = await keyFromMasterPassword(password, salt, ARGON2_PARAMS);
  return wrap(kek, vaultKey, "master", salt, ARGON2_PARAMS);
}

async function rawFromMaster(password: string, wrapped: MasterKey): Promise<Bytes> {
  const kek = await keyFromMasterPassword(password, fromBase64(wrapped.salt), wrapped.kdf_params);
  return unwrap(kek, wrapped, "master");
}

async function rawFromRecovery(text: string, wrapped: RecoveryKey): Promise<Bytes> {
  const recovery = await parseRecoveryKey(text);
  if (!recovery) throw new Error("Recovery key is not valid");
  return unwrap(await keyFromRecoveryBytes(recovery, fromBase64(wrapped.salt)), wrapped, "recovery");
}

/** Makes a new random Vault Key and wraps it twice. Only `master` and `recovery` may be sent out. */
export async function createVaultKeys(masterPassword: string) {
  const vaultKey = randomBytes(32);
  const recoveryBytes = createRecoveryBytes();
  const recoverySalt = randomBytes(32);

  const master = await wrapForMaster(vaultKey, masterPassword);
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
export const unlockWithMasterPassword = (password: string, wrapped: MasterKey) =>
  withRawKey(rawFromMaster(password, wrapped), importAesKey);

/** Rejects when the recovery key is mistyped, wrong, or the stored key was changed. */
export const unlockWithRecoveryKey = (text: string, wrapped: RecoveryKey) =>
  withRawKey(rawFromRecovery(text, wrapped), importAesKey);

type Proof = { password: string; wrapped: MasterKey } | { recoveryKey: string; wrapped: RecoveryKey };

/**
 * Wraps the same Vault Key for a new master password. Items are not touched (PRD 6.4).
 * The new wrap is opened again before it is returned, so a bad one can never be saved.
 */
export function rewrapForNewMaster(proof: Proof, newPassword: string) {
  const raw =
    "password" in proof
      ? rawFromMaster(proof.password, proof.wrapped)
      : rawFromRecovery(proof.recoveryKey, proof.wrapped);
  return withRawKey(raw, async (vaultKey) => {
    const master = await wrapForMaster(vaultKey, newPassword);
    await withRawKey(rawFromMaster(newPassword, master), async (check) => {
      if (check.some((byte, i) => byte !== vaultKey[i])) throw new Error("New wrap does not match");
    });
    return { master, key: await importAesKey(vaultKey) };
  });
}

/** The master password was right. Holds the key made from it, not the password and not the Vault Key. */
export type MasterProof = { kek: CryptoKey; wrapped: MasterKey };

/** Rejects when the master password is wrong. */
export async function proveMaster(password: string, wrapped: MasterKey): Promise<MasterProof> {
  const kek = await keyFromMasterPassword(password, fromBase64(wrapped.salt), wrapped.kdf_params);
  await withRawKey(unwrap(kek, wrapped, "master"), async () => {});
  return { kek, wrapped };
}

/** Wraps the same Vault Key once more, for one passkey. Opened again before it is returned, like above. */
export function wrapForPasskey({ kek, wrapped }: MasterProof, secret: Bytes, params: PasskeyParams): Promise<PasskeyKey> {
  return withRawKey(unwrap(kek, wrapped, "master"), async (vaultKey) => {
    const salt = randomBytes(32);
    const passkey = await wrap(await keyFromPasskeySecret(secret, salt), vaultKey, "passkey", salt, params);
    await withRawKey(rawFromPasskey(secret, passkey), async (check) => {
      if (check.some((byte, i) => byte !== vaultKey[i])) throw new Error("New wrap does not match");
    });
    return passkey;
  });
}

const rawFromPasskey = async (secret: Bytes, wrapped: PasskeyKey) =>
  unwrap(await keyFromPasskeySecret(secret, fromBase64(wrapped.salt)), wrapped, "passkey");

/** Rejects when the passkey belongs to another vault or the stored key was changed. */
export const unlockWithPasskey = (secret: Bytes, wrapped: PasskeyKey) => withRawKey(rawFromPasskey(secret, wrapped), importAesKey);
