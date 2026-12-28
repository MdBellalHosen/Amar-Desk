import { type Bytes, fromBase64, randomBytes, toBase64, utf8 } from "./bytes";

// Face ID, Touch ID or a fingerprint through WebAuthn (PRD 6.4). Browser only.
//
// This is not a login. No server checks a signature, so the challenge is only a random number.
// What counts is the PRF extension: after Face ID the passkey turns our fixed input into
// 32 secret bytes that nobody can make without that passkey. Those bytes open the Vault Key.

const PRF_INPUT = utf8("amar-desk/vault-passkey/v1");

/** The passkey was made or found, but this device or browser gives no secret with it. */
export class NoPasskeySecret extends Error {}

/** Can this device ask for a face or a finger at all? PRF itself only shows once a passkey is made. */
export async function hasFaceOrFinger(): Promise<boolean> {
  if (typeof PublicKeyCredential === "undefined") return false;
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
}

const toSecret = (output?: BufferSource): Bytes | null => {
  if (!output) return null;
  const bytes = ArrayBuffer.isView(output) ? new Uint8Array(output.buffer, output.byteOffset, output.byteLength) : new Uint8Array(output);
  return new Uint8Array(bytes);
};

const listed = (ids: string[]) => ids.map((id) => ({ type: "public-key" as const, id: fromBase64(id) }));

/**
 * Makes a passkey on this device. Some browsers give the secret at once. Others say only that they can,
 * and then `secret` is null: ask again with readPasskey, from a new tap.
 */
export async function createPasskey(existingIds: string[]): Promise<{ credentialId: string; secret: Bytes | null }> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { id: location.hostname, name: "Amar Desk" },
      user: { id: randomBytes(32), name: "Amar Desk Vault", displayName: "Amar Desk Vault" },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }, // ES256
        { type: "public-key", alg: -257 }, // RS256, for Windows Hello
      ],
      excludeCredentials: listed(existingIds),
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
      extensions: { prf: { eval: { first: PRF_INPUT } } },
    },
  })) as PublicKeyCredential;

  const credentialId = toBase64(new Uint8Array(credential.rawId));
  const { prf } = credential.getClientExtensionResults();
  const secret = toSecret(prf?.results?.first);
  if (!secret && !prf?.enabled) {
    await forgetPasskey(credentialId);
    throw new NoPasskeySecret();
  }
  return { credentialId, secret };
}

/** Asks for a face or a finger, and gives the secret of whichever of these passkeys answered. */
export async function readPasskey(ids: string[]): Promise<{ credentialId: string; secret: Bytes }> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      rpId: location.hostname,
      challenge: randomBytes(32),
      allowCredentials: listed(ids),
      userVerification: "required",
      extensions: { prf: { eval: { first: PRF_INPUT } } },
    },
  })) as PublicKeyCredential;
  const secret = toSecret(credential.getClientExtensionResults().prf?.results?.first);
  if (!secret) throw new NoPasskeySecret();
  return { credentialId: toBase64(new Uint8Array(credential.rawId)), secret };
}

/** Tells the phone's password app that this passkey opens nothing now. Older browsers cannot be told. */
export async function forgetPasskey(credentialId: string): Promise<void> {
  const url64 = credentialId.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const signal = (PublicKeyCredential as { signalUnknownCredential?: (options: object) => Promise<void> }).signalUnknownCredential;
  await signal?.call(PublicKeyCredential, { rpId: location.hostname, credentialId: url64 }).catch(() => {});
}
