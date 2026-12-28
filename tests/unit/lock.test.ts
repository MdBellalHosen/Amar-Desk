import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isGoodAnswer, isLocked, newChallenge, readLock, safePath } from "@/lib/auth/lock";

const SITE = "https://amar-desk.example";
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const lock = { id: "phone", key: publicKey.export({ format: "der", type: "spki" }).toString("base64url") };
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest();

/** What a phone gives after Face ID. */
function phone({ challenge = "", origin = SITE, host = "amar-desk.example", type = "webauthn.get", flags = 0x05, key = privateKey } = {}) {
  const client = Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const device = Buffer.concat([sha256(host), Buffer.from([flags]), Buffer.alloc(4)]);
  const signature = sign("sha256", Buffer.concat([device, sha256(client)]), key);
  return { client: client.toString("base64url"), device: device.toString("base64url"), signature: signature.toString("base64url") };
}

describe("Face ID lock", () => {
  it("ঠিক ফোনের ঠিক উত্তরে খোলে", () => {
    const challenge = newChallenge();
    expect(isGoodAnswer(phone({ challenge }), lock, challenge, SITE)).toBe(true);
  });

  it("পুরনো উত্তর, অন্য site, অন্য চাবি বা মুখ না দেখানো উত্তরে খোলে না", () => {
    const challenge = newChallenge();
    const good = phone({ challenge });
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    const wrong = {
      "আগের challenge": phone({ challenge: newChallenge() }),
      "অন্য site": phone({ challenge, origin: "https://evil.example" }),
      "অন্য site-এর passkey": phone({ challenge, host: "evil.example" }),
      "passkey বানানোর উত্তর": phone({ challenge, type: "webauthn.create" }),
      "শুধু ছোঁয়া": phone({ challenge, flags: 0x01 }),
      "অন্য চাবি": phone({ challenge, key: other }),
      "বদলানো উত্তর": { ...good, device: phone({ challenge, flags: 0x45 }).device },
      "এলোমেলো": { client: "e30", device: "x", signature: "x" },
    };
    for (const [name, answer] of Object.entries(wrong)) expect(isGoodAnswer(answer, lock, challenge, SITE), name).toBe(false);
  });

  it("Cookie দেখে বোঝে lock আছে কি না", () => {
    const jar = (cookies: Record<string, string>) => ({ get: (name: string) => (name in cookies ? { value: cookies[name] } : undefined) });
    const on = { "app-lock": JSON.stringify(lock) };
    expect(isLocked(jar({}), "visit")).toBe(false);
    expect(isLocked(jar({ "app-left": "1" }), "visit")).toBe(false);
    expect(isLocked(jar(on), "visit")).toBe(true);
    expect(isLocked(jar(on), "action")).toBe(true);
    expect(isLocked(jar({ "app-lock": "damaged" }), "visit")).toBe(true); // closed, and the password still opens it
    expect(isLocked(jar({ ...on, "app-open": "1" }), "visit")).toBe(false);
    // The app went to the background: no page opens any more, but its last save still gets through.
    expect(isLocked(jar({ ...on, "app-open": "1", "app-left": "1" }), "visit")).toBe(true);
    expect(isLocked(jar({ ...on, "app-open": "1", "app-left": "1" }), "action")).toBe(false);
    expect(readLock(jar({ "app-lock": JSON.stringify(lock) }))).toEqual(lock);
    expect(readLock(jar({ "app-lock": "damaged" }))).toBeNull();
  });

  it("খোলার পর শুধু এই site-এর ভেতরে যায়", () => {
    for (const good of ["/", "/tasks", "/notes/3f-1", "/analytics?period=week&x=1"]) expect(safePath(good)).toBe(good);
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "tasks", "/lock?to=/lock", "/a:b", undefined, ["/"]]) {
      expect(safePath(bad), String(bad)).toBe("/");
    }
  });
});
