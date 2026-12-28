import { beforeAll, describe, expect, it } from "vitest";
import { open, seal } from "@/lib/crypto/aead";
import { fromBase64, randomBytes, toBase64, utf8 } from "@/lib/crypto/bytes";
import {
  createRecoveryBytes,
  formatRecoveryKey,
  parseRecoveryKey,
} from "@/lib/crypto/recovery-key";
import {
  createVaultKeys,
  proveMaster,
  rewrapForNewMaster,
  unlockWithMasterPassword,
  unlockWithPasskey,
  unlockWithRecoveryKey,
  wrapForPasskey,
} from "@/lib/crypto/vault-key";
import { passkeyKeySchema } from "@/lib/crypto/wrapped-key-schema";

const MASTER = "নীল নৌকা ভাসে রাতের নদীতে 7";

const flipOneBit = (base64: string) => {
  const bytes = fromBase64(base64);
  bytes[5] ^= 1;
  return toBase64(bytes);
};

describe("vault key (PRD 6.4 ও section 10)", () => {
  let keys: Awaited<ReturnType<typeof createVaultKeys>>;
  beforeAll(async () => {
    keys = await createVaultKeys(MASTER);
  });

  it("master password আর recovery key একই Vault Key খোলে", async () => {
    const byMaster = await unlockWithMasterPassword(MASTER, keys.master);
    const byRecovery = await unlockWithRecoveryKey(keys.recoveryKey, keys.recovery);
    const sealed = await seal(byMaster, utf8("facebook password"), "item-1/1");
    expect(new TextDecoder().decode(await open(byRecovery, sealed, "item-1/1"))).toBe("facebook password");
  });

  it("খোলা Vault Key code দিয়ে বের করা যায় না", async () => {
    const key = await unlockWithMasterPassword(MASTER, keys.master);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });

  it("ভুল master password বা recovery key-তে খোলে না", async () => {
    await expect(unlockWithMasterPassword(MASTER + " ", keys.master)).rejects.toThrow();
    const other = await formatRecoveryKey(createRecoveryBytes());
    await expect(unlockWithRecoveryKey(other, keys.recovery)).rejects.toThrow();
  });

  it("এক bit বদলালেও খোলে না", async () => {
    for (const field of ["wrapped_key", "iv", "salt"] as const) {
      const changed = { ...keys.recovery, [field]: flipOneBit(keys.recovery[field]) };
      await expect(unlockWithRecoveryKey(keys.recoveryKey, changed), field).rejects.toThrow();
    }
  });

  describe("Face ID (passkey PRF)", () => {
    const params = {
      kdf: "webauthn-prf-hkdf-sha256" as const,
      v: 1 as const,
      credential_id: toBase64(utf8("credential")),
      rp_id: "localhost",
    };

    it("একই Vault Key খোলে, আর master password বদলালেও কাজ করে", async () => {
      const secret = randomBytes(32);
      const passkey = await wrapForPasskey(await proveMaster(MASTER, keys.master), secret, params);
      expect(passkeyKeySchema.safeParse(passkey).success).toBe(true);
      const { key } = await rewrapForNewMaster({ password: MASTER, wrapped: keys.master }, "নতুন লম্বা master password 9");
      const sealed = await seal(key, utf8("facebook password"), "item-1/1");
      const byFace = await unlockWithPasskey(secret, passkey);
      expect(new TextDecoder().decode(await open(byFace, sealed, "item-1/1"))).toBe("facebook password");
      await expect(crypto.subtle.exportKey("raw", byFace)).rejects.toThrow();
    });

    it("অন্য passkey, বদলানো key বা অন্য ধরনের key দিয়ে খোলে না", async () => {
      const secret = randomBytes(32);
      const passkey = await wrapForPasskey(await proveMaster(MASTER, keys.master), secret, params);
      await expect(unlockWithPasskey(randomBytes(32), passkey)).rejects.toThrow();
      await expect(unlockWithPasskey(secret, { ...passkey, wrapped_key: flipOneBit(passkey.wrapped_key) })).rejects.toThrow();
      await expect(unlockWithPasskey(secret, { ...passkey, wrapped_key: keys.recovery.wrapped_key, iv: keys.recovery.iv })).rejects.toThrow();
    });

    it("ভুল master password দিয়ে passkey বসানো যায় না", async () => {
      await expect(proveMaster("ভুল password", keys.master)).rejects.toThrow();
    });
  });

  it("এক জায়গার ciphertext অন্য জায়গায় বসালে খোলে না", async () => {
    const key = await unlockWithRecoveryKey(keys.recoveryKey, keys.recovery);
    const sealed = await seal(key, utf8("secret"), "item-1/1");
    await expect(open(key, sealed, "item-2/1")).rejects.toThrow();
    await expect(open(key, sealed, "item-1/2")).rejects.toThrow();
  });

  it("PRD-র Argon2id মান ব্যবহার করে, আর দুর্বল মান মানে না", async () => {
    expect(keys.master.kdf_params).toMatchObject({ memoryKiB: 65536, iterations: 3, parallelism: 1 });
    const weak = { ...keys.master, kdf_params: { ...keys.master.kdf_params, memoryKiB: 8 } };
    await expect(unlockWithMasterPassword(MASTER, weak)).rejects.toThrow(/Unsafe/);
  });

  it("প্রতিবার নতুন IV হয়, আর database-এর সীমার সঙ্গে মেলে", async () => {
    const key = await unlockWithRecoveryKey(keys.recoveryKey, keys.recovery);
    const ivs = await Promise.all(Array.from({ length: 50 }, () => seal(key, utf8("x"), "c")));
    expect(new Set(ivs.map((s) => toBase64(s.iv))).size).toBe(50);
    for (const wrapped of [keys.master, keys.recovery]) {
      expect(wrapped.wrapped_key).toHaveLength(64);
      expect(wrapped.iv).toHaveLength(16);
      expect(wrapped.salt.length).toBeGreaterThanOrEqual(22);
    }
  });

  it("বাইরে পাঠানোর অংশে কোনো গোপন মান নেই", () => {
    const sent = JSON.stringify([keys.master, keys.recovery]);
    expect(sent).not.toContain(MASTER);
    expect(sent).not.toContain(keys.recoveryKey.slice(0, 9));
  });
});

describe("recovery key", () => {
  it("২৫৬ bit, ১৪টি ভাগে লেখা, আর হুবহু ফেরে", async () => {
    for (let i = 0; i < 200; i++) {
      const bytes = createRecoveryBytes();
      const text = await formatRecoveryKey(bytes);
      expect(text).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/);
      expect(await parseRecoveryKey(text)).toEqual(bytes);
    }
  });

  it("ছোট হাতের অক্ষর, space আর O/0, I/1 গুলিয়ে ফেলা মেনে নেয়", async () => {
    const bytes = new Uint8Array(32).fill(0b00001000);
    const text = await formatRecoveryKey(bytes);
    const messy = text.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l");
    expect(await parseRecoveryKey(messy)).toEqual(bytes);
  });

  it("একটা অক্ষর ভুল বা কম হলে ধরে ফেলে", async () => {
    const text = await formatRecoveryKey(createRecoveryBytes());
    const wrong = (text[0] === "A" ? "B" : "A") + text.slice(1);
    expect(await parseRecoveryKey(wrong)).toBeNull();
    expect(await parseRecoveryKey(text.slice(0, -1))).toBeNull();
    expect(await parseRecoveryKey("")).toBeNull();
  });
});
