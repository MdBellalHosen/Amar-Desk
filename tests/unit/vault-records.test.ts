import { beforeAll, describe, expect, it } from "vitest";
import { fromBase64, randomBytes, toBase64 } from "@/lib/crypto/bytes";
import {
  openDocumentMeta,
  openFile,
  openItem,
  openJournal,
  sealDocumentMeta,
  sealFile,
  sealItem,
  sealJournal,
  type VaultItem,
} from "@/lib/crypto/records";
import {
  createVaultKeys,
  rewrapForNewMaster,
  unlockWithMasterPassword,
  unlockWithRecoveryKey,
} from "@/lib/crypto/vault-key";
import { detectType, downloadName, formatSize, titleFromFileName } from "@/lib/files";
import { generatePassword } from "@/lib/password-generator";

const MASTER = "নীল নৌকা ভাসে রাতের নদীতে 7";
const item: VaultItem = {
  site: "GitHub",
  username: "someone",
  password: "s3cret-Pass!",
  url: "https://github.com",
  note: "বাংলা note",
  category: "code",
  tags: ["work"],
  passwordChangedOn: "2026-12-28",
};
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

let keys: Awaited<ReturnType<typeof createVaultKeys>>;
let key: CryptoKey;
beforeAll(async () => {
  keys = await createVaultKeys(MASTER);
  key = await unlockWithMasterPassword(MASTER, keys.master);
});

const flip = (base64: string, at: number) => {
  const bytes = fromBase64(base64);
  bytes[at] ^= 1;
  return toBase64(bytes);
};

describe("Vault item", () => {
  it("encrypt করে আবার খুললে হুবহু ফেরে", async () => {
    expect(await openItem(key, ID, 1, await sealItem(key, ID, 1, item))).toEqual(item);
  });

  it("এক byte বদলালে, বা অন্য item বা version-এ বসালে খোলে না", async () => {
    const sealed = await sealItem(key, ID, 2, item);
    await expect(openItem(key, ID, 2, { ...sealed, ciphertext: flip(sealed.ciphertext, 9) })).rejects.toThrow();
    await expect(openItem(key, ID, 2, { ...sealed, iv: flip(sealed.iv, 0) })).rejects.toThrow();
    await expect(openItem(key, OTHER, 2, sealed)).rejects.toThrow();
    await expect(openItem(key, ID, 1, sealed)).rejects.toThrow();
    await expect(openDocumentMeta(key, ID, 2, sealed)).rejects.toThrow();
  });

  it("ciphertext-এর মাপ দেখে password কত লম্বা বোঝা যায় না", async () => {
    const size = async (password: string) => (await sealItem(key, ID, 1, { ...item, password })).ciphertext.length;
    expect(await size("short")).toBe(await size("a".repeat(40)));
  });
});

describe("Master password বদল", () => {
  const NEW = "সকালের চা আর পুরনো বই 42";

  it("পুরনো master বা recovery key দিয়ে বদলানো যায়, আর পুরনো item নতুনটায় খোলে", async () => {
    const sealed = await sealItem(key, ID, 1, item);
    for (const proof of [
      { password: MASTER, wrapped: keys.master },
      { recoveryKey: keys.recoveryKey, wrapped: keys.recovery },
    ]) {
      const { master } = await rewrapForNewMaster(proof, NEW);
      expect(await openItem(await unlockWithMasterPassword(NEW, master), ID, 1, sealed)).toEqual(item);
      await expect(unlockWithMasterPassword(MASTER, master)).rejects.toThrow();
    }
    expect(await openItem(await unlockWithRecoveryKey(keys.recoveryKey, keys.recovery), ID, 1, sealed)).toEqual(item);
  });

  it("ভুল প্রমাণ দিলে কিছু বানায় না", async () => {
    await expect(rewrapForNewMaster({ password: "wrong password here", wrapped: keys.master }, NEW)).rejects.toThrow();
    await expect(rewrapForNewMaster({ recoveryKey: "AAAA", wrapped: keys.recovery }, NEW)).rejects.toThrow();
  });
});

describe("Locked file", () => {
  it("২০ MB পর্যন্ত encrypt হয়ে হুবহু ফেরে, বাড়ে মাত্র ১৬ byte", async () => {
    const file = new Uint8Array(20 * 1024 * 1024);
    file.set(randomBytes(1024), 5_000_000);
    const { ciphertext, iv } = await sealFile(key, ID, file);
    expect(ciphertext.length).toBe(file.length + 16);
    const opened = await openFile(key, ID, ciphertext, iv);
    expect(Buffer.compare(opened, file)).toBe(0);
    await expect(openFile(key, OTHER, ciphertext, iv)).rejects.toThrow();
  });

  it("নাম ও tag encrypted থাকে", async () => {
    const meta = { title: "আমার NID", mimeType: "application/pdf", tags: ["পরিচয়"] };
    const sealed = await sealDocumentMeta(key, ID, 1, meta);
    expect(Buffer.from(sealed.ciphertext, "base64").includes("NID")).toBe(false);
    expect(await openDocumentMeta(key, ID, 1, sealed)).toEqual(meta);
  });
});

describe("Password generator", () => {
  it("চাওয়া দৈর্ঘ্যের হয়, প্রতি ধরনের অন্তত একটা থাকে, আর মেলে না", () => {
    const made = Array.from({ length: 300 }, () => generatePassword(20, true));
    expect(new Set(made).size).toBe(300);
    for (const password of made) {
      expect(password).toHaveLength(20);
      for (const kind of [/[a-z]/, /[A-Z]/, /[2-9]/, /[^A-Za-z0-9]/]) expect(password).toMatch(kind);
      expect(password).not.toMatch(/[lIO01]/);
    }
    expect(generatePassword(16, false)).toMatch(/^[A-Za-z2-9]{16}$/);
    expect(generatePassword(3, true)).toHaveLength(12);
  });

  it("সব অক্ষর প্রায় সমান বার আসে", () => {
    const count = new Map<string, number>();
    for (const char of Array.from({ length: 2000 }, () => generatePassword(40, false)).join("")) {
      count.set(char, (count.get(char) ?? 0) + 1);
    }
    const letters = [...count].filter(([char]) => /[a-z]/.test(char)).map(([, n]) => n);
    expect(Math.max(...letters) / Math.min(...letters)).toBeLessThan(1.35);
  });
});

describe("File", () => {
  const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

  it("ধরন নাম দেখে নয়, ভেতরের byte দেখে ঠিক করে", () => {
    expect(detectType(bytes("%PDF-1.7"), "x.jpg")).toBe("application/pdf");
    expect(detectType(bytes("\xFF\xD8\xFF\xE0"), "x")).toBe("image/jpeg");
    expect(detectType(bytes("\x89PNG\r\n\x1A\n"), "x")).toBe("image/png");
    expect(detectType(bytes("\0\0\0\x18ftypheic"), "IMG.HEIC")).toBe("image/heic");
    expect(detectType(bytes("PK\x03\x04"), "cv.docx")).toMatch(/wordprocessingml/);
    expect(detectType(bytes("PK\x03\x04"), "a.xlsx")).toMatch(/spreadsheetml/);
    expect(detectType(bytes("PK\x03\x04"), "a.zip")).toBeNull();
    expect(detectType(bytes("<html>"), "page.pdf")).toBeNull();
    expect(detectType(bytes("MZ"), "setup.pdf")).toBeNull();
  });

  it("নাম ও মাপ", () => {
    expect(titleFromFileName("SSC সনদ.final.pdf")).toBe("SSC সনদ.final");
    expect(downloadName("a/b: ২০২৬?", "application/pdf")).toBe("a b ২০২৬.pdf");
    expect(formatSize(500)).toBe("1 KB");
    expect(formatSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

it("Journal (M17): শুধু ঠিক চাবি, ঠিক দিন আর ঠিক version-এ খোলে", async () => {
  const text = "আজ capstone-এর প্রথম অংশ শেষ হলো।";
  const sealed = await sealJournal(key, ID, 1, "2026-12-28", text);
  expect(JSON.stringify(sealed)).not.toContain("capstone");
  expect(await openJournal(key, ID, 1, "2026-12-28", sealed)).toBe(text);
  await expect(openJournal(key, ID, 1, "2026-12-27", sealed)).rejects.toThrow(); // moved to another day
  await expect(openJournal(key, ID, 2, "2026-12-28", sealed)).rejects.toThrow(); // an old text put back
  await expect(openJournal(key, OTHER, 1, "2026-12-28", sealed)).rejects.toThrow();
  await expect(openItem(key, ID, 1, sealed)).rejects.toThrow(); // not a password item either
});
