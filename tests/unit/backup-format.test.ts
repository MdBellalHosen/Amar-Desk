import { beforeAll, describe, expect, it } from "vitest";
import {
  type BackupData,
  type BackupHeader,
  BackupReader,
  BackupWriter,
  countRows,
  DamagedBackup,
  gunzip,
  gzip,
  NotABackup,
} from "@/lib/backup/format";
import { type Bytes, randomBytes } from "@/lib/crypto/bytes";
import { createVaultKeys, unlockWithMasterPassword, unlockWithRecoveryKey } from "@/lib/crypto/vault-key";

const MASTER = "নীল নৌকা ভাসে রাতের নদীতে 7";
let keys: Awaited<ReturnType<typeof createVaultKeys>>;
let key: CryptoKey;
beforeAll(async () => {
  keys = await createVaultKeys(MASTER);
  key = await unlockWithMasterPassword(MASTER, keys.master);
});

const data = { accounts: [{ name: "গোপন হিসাব" }], notes: [], documents: [], settings: {} } as BackupData;
async function make(files: Bytes[], id: string = crypto.randomUUID()) {
  const header: BackupHeader = {
    id,
    createdAt: "2026-12-28T00:00:00.000Z",
    parts: files.length + 1,
    keys: { master: keys.master, recovery: keys.recovery },
  };
  const writer = new BackupWriter(header, key);
  await writer.add(await gzip(JSON.stringify(data)));
  for (const file of files) await writer.add(file);
  return writer.finish();
}
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe("Backup file (M23)", () => {
  it("শুধু file আর master password বা recovery key দিয়েই সব ফেরে", async () => {
    const file = randomBytes(60_000);
    const reader = await BackupReader.read(await make([file, randomBytes(1)]));
    for (const opened of [
      await unlockWithMasterPassword(MASTER, reader.header.keys.master),
      await unlockWithRecoveryKey(keys.recoveryKey, reader.header.keys.recovery),
    ]) {
      expect(JSON.parse(await gunzip(await reader.part(opened, 0)))).toEqual(data);
      expect(await reader.part(opened, 1)).toEqual(file);
    }
    expect(countRows(data)).toEqual({ accounts: 1, notes: 0, documents: 0 });
  });

  it("file-এর ভেতরে plain text নেই", async () => {
    const text = Buffer.from(await bytesOf(await make([])));
    expect(text.includes("গোপন")).toBe(false);
    expect(text.includes("accounts")).toBe(false);
  });

  it("যেকোনো byte বদলালে ধরা পড়ে", async () => {
    const good = await bytesOf(await make([randomBytes(50)]));
    const tryAll = async (bytes: Uint8Array<ArrayBuffer>) => {
      const reader = await BackupReader.read(new Blob([bytes]));
      const opened = await unlockWithMasterPassword(MASTER, reader.header.keys.master);
      for (let i = 0; i < reader.header.parts; i++) await reader.part(opened, i);
    };
    await tryAll(good);
    const headerEnd = 13 + new DataView(good.buffer).getUint32(9);
    for (const at of [headerEnd + 1, headerEnd + 6, headerEnd + 30, good.length - 1, good.length - 60]) {
      const bad = good.slice();
      bad[at] ^= 1;
      await expect(tryAll(bad), `byte ${at}`).rejects.toThrow();
    }
    await expect(tryAll(good.slice(0, -5))).rejects.toThrow(DamagedBackup);
  });

  it("অংশ বাদ দিলে, অদলবদল করলে বা অন্য backup-এর অংশ বসালে খোলে না", async () => {
    const id = crypto.randomUUID();
    const blob = await make([randomBytes(40), randomBytes(40)], id);
    const bytes = await bytesOf(blob);
    const size = 4 + 12 + 40 + 16;
    const [first, second] = [bytes.slice(-2 * size, -size), bytes.slice(-size)];
    const swapped = await BackupReader.read(new Blob([bytes.slice(0, -2 * size), second, first]));
    await expect(swapped.part(key, 1)).rejects.toThrow(DamagedBackup);
    await expect(BackupReader.read(new Blob([bytes.slice(0, -size)]))).rejects.toThrow(DamagedBackup);

    const other = await bytesOf(await make([randomBytes(40), randomBytes(40)]));
    const mixed = await BackupReader.read(new Blob([bytes.slice(0, -size), other.slice(-size)]));
    await expect(mixed.part(key, 2)).rejects.toThrow(DamagedBackup);
  });

  it("অন্য কোনো file দিলে বলে এটা backup নয়", async () => {
    await expect(BackupReader.read(new Blob(["%PDF-1.7 something else"]))).rejects.toThrow(NotABackup);
    await expect(BackupReader.read(new Blob([]))).rejects.toThrow(NotABackup);
  });
});
