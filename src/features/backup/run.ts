import { documentUrl, finishUpload, resumeUpload } from "@/features/documents/actions";
import { sendFile } from "@/features/documents/upload";
import type { VaultKeys } from "@/features/vault/types";
import {
  type BackupData,
  BackupReader,
  BackupWriter,
  countRows,
  DamagedBackup,
  gunzip,
  gzip,
} from "@/lib/backup/format";
import type { Bytes } from "@/lib/crypto/bytes";
import { todayInDhaka } from "@/lib/dates";
import { restoreDatabase, waitingFiles } from "./actions";

const TAG_BYTES = 16;
/** What lies in storage: a locked file is stored encrypted, and goes into the backup that way. */
const storedSize = (document: BackupData["documents"][number]) =>
  document.size + (document.mode === "locked" ? TAG_BYTES : 0);

export type Progress = (step: "data" | "files" | "check", done: number, total: number) => void;

async function download(id: string): Promise<Bytes> {
  const address = await documentUrl({ id });
  if ("error" in address) throw new Error(address.error);
  const response = await fetch(address.url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

type NewBackup = { vaultKey: CryptoKey; keys: VaultKeys; withFiles: boolean; onProgress: Progress };

/** Makes the file, then opens it again from start to end. Only a backup that opens is handed over. */
export async function createBackup({ vaultKey, keys, withFiles, onProgress }: NewBackup) {
  onProgress("data", 0, 1);
  const response = await fetch("/backup/data", { cache: "no-store" });
  if (!response.ok || response.redirected) throw new Error("Data could not be read");
  let packed: Bytes = new Uint8Array(await response.arrayBuffer());
  const data = JSON.parse(await gunzip(packed)) as BackupData;
  if (!withFiles && data.documents.length > 0) {
    data.documents = [];
    packed = await gzip(JSON.stringify(data));
  }

  const writer = new BackupWriter(
    {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      parts: data.documents.length + 1,
      keys: { master: keys.master, recovery: keys.recovery },
    },
    vaultKey,
  );
  await writer.add(packed);
  for (const [index, document] of data.documents.entries()) {
    onProgress("files", index, data.documents.length);
    const file = await download(document.id);
    if (file.length !== storedSize(document)) throw new Error("A file has the wrong size");
    await writer.add(file);
  }
  const blob = writer.finish();

  const checked = await checkBackup(await BackupReader.read(blob), vaultKey, onProgress);
  const counts = countRows(checked);
  if (JSON.stringify(counts) !== JSON.stringify(countRows(data))) throw new DamagedBackup();
  return { blob, counts, name: `amar-desk-${todayInDhaka()}.backup` };
}

/** Decrypts every part and compares every file with what the backup says about it. */
export async function checkBackup(reader: BackupReader, key: CryptoKey, onProgress: Progress): Promise<BackupData> {
  const total = reader.header.parts;
  onProgress("check", 0, total);
  const data = JSON.parse(await gunzip(await reader.part(key, 0))) as BackupData;
  if (data.documents.length !== total - 1) throw new DamagedBackup();
  for (const [index, document] of data.documents.entries()) {
    onProgress("check", index + 1, total);
    const file = await reader.part(key, index + 1);
    if (file.length !== storedSize(document)) throw new DamagedBackup();
  }
  return data;
}

type Restore = { reader: BackupReader; key: CryptoKey; data: BackupData; databaseIsEmpty: boolean; onProgress: Progress };

/** The data goes in first, in one step. Files follow one by one, and can be continued after a break. */
export async function restoreBackup({ reader, key, data, databaseIsEmpty, onProgress }: Restore): Promise<{ error?: string }> {
  if (databaseIsEmpty) {
    onProgress("data", 0, 1);
    const form = new FormData();
    form.set("data", new Blob([await gzip(JSON.stringify(data))]));
    form.set("keys", JSON.stringify(reader.header.keys));
    const result = await restoreDatabase(form);
    if (result.error) return result;
  }

  const waiting = new Set(await waitingFiles());
  const files = data.documents.map(({ id }, index) => ({ id, part: index + 1 })).filter(({ id }) => waiting.has(id));
  for (const [index, { id, part }] of files.entries()) {
    onProgress("files", index, files.length);
    const address = await resumeUpload({ id });
    if ("error" in address) return address;
    const sent = await sendFile(address, new Blob([await reader.part(key, part)]), undefined, true);
    if (!sent) return { error: "কিছু file বাকি আছে। Internet দেখে আবার চাপুন, বাকিগুলো থেকে শুরু হবে।" };
    const finished = await finishUpload({ id });
    if (finished.error) return finished;
  }
  return {};
}
