import type { Answer, LockKey } from "@/lib/auth/lock";

// The browser's half of the Face ID lock (src/lib/auth/lock.ts).

const encode = (bytes: ArrayBuffer) =>
  btoa(Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
const random = () => crypto.getRandomValues(new Uint8Array(32));

export async function hasFaceOrFinger(): Promise<boolean> {
  if (typeof PublicKeyCredential === "undefined") return false;
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
}

/** Makes a passkey on this device. The Admin is signed in here, so nothing has to be proved yet. */
export async function makeLockKey(): Promise<LockKey> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { id: location.hostname, name: "Amar Desk" },
      user: { id: random(), name: "Amar Desk Lock", displayName: "Amar Desk Lock" },
      challenge: random(),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }, // ES256
        { type: "public-key", alg: -257 }, // RS256, for Windows Hello
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "discouraged", userVerification: "required" },
    },
  })) as PublicKeyCredential;
  const key = (credential.response as AuthenticatorAttestationResponse).getPublicKey();
  if (!key) throw new Error("This browser does not show the public key");
  return { id: encode(credential.rawId), key: encode(key) };
}

export async function askFace(id: string, challenge: string): Promise<Answer> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      rpId: location.hostname,
      challenge: decode(challenge),
      allowCredentials: [{ type: "public-key", id: decode(id), transports: ["internal"] }],
      userVerification: "required",
    },
  })) as PublicKeyCredential;
  const { clientDataJSON, authenticatorData, signature } = credential.response as AuthenticatorAssertionResponse;
  return { client: encode(clientDataJSON), device: encode(authenticatorData), signature: encode(signature) };
}

export function faceProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "Face ID নেওয়া হয়নি। আবার চাপুন।";
  return "এই browser-এ Face ID বা fingerprint কাজ করছে না।";
}
