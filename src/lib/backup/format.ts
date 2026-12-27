import { open, seal } from "@/lib/crypto/aead";
import type { Bytes } from "@/lib/crypto/bytes";
import type { MasterKey, RecoveryKey } from "@/lib/crypto/vault-key";

// The backup file. Everything after the header is encrypted with the Vault Key, and the header
// carries that key wrapped by the master password and the recovery key. So one of those two
// is enough to open the file, on any device, even if this database no longer exists.
//
//   "AMARDESK1"  header length (4 bytes)  header (JSON)
//   then for each part:  length (4 bytes)  IV (12 bytes)  ciphertext
//
// Part 0 is all the data as gzipped JSON. The rest are the document files, in the order of its
// `documents` list. Every part is tied to this backup, its place and the number of parts, so
// parts that are missing, swapped or taken from another backup do not open.

const MAGIC = "AMARDESK1";
const LARGEST_HEADER = 10_000;

export type BackupHeader = {
  id: string;
  createdAt: string;
  parts: number;
  keys: { master: MasterKey; recovery: RecoveryKey };
};

const contextFor = (header: BackupHeader, part: number) =>
  `amar-desk/backup/v1/${header.id}/${header.createdAt}/${part}/${header.parts}`;

function uint32(value: number): Bytes {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

/** Collects parts one at a time, so only one file has to be in memory at once. */
export class BackupWriter {
  readonly #chunks: Blob[];
  #written = 0;

  constructor(
    readonly header: BackupHeader,
    private readonly key: CryptoKey,
  ) {
    const text = new TextEncoder().encode(JSON.stringify(header));
    this.#chunks = [new Blob([MAGIC, uint32(text.length), text])];
  }

  async add(content: Bytes) {
    const { ciphertext, iv } = await seal(this.key, content, contextFor(this.header, this.#written));
    this.#chunks.push(new Blob([uint32(iv.length + ciphertext.length), iv, ciphertext]));
    this.#written++;
  }

  finish(): Blob {
    if (this.#written !== this.header.parts) throw new Error("Backup is not complete");
    return new Blob(this.#chunks, { type: "application/octet-stream" });
  }
}

export class NotABackup extends Error {}
export class DamagedBackup extends Error {}

const slice = async (file: Blob, from: number, length: number): Promise<Bytes> => {
  const bytes = new Uint8Array(await file.slice(from, from + length).arrayBuffer());
  if (bytes.length !== length) throw new DamagedBackup("The file ends too early");
  return bytes;
};
const readUint32 = (bytes: Bytes) => new DataView(bytes.buffer).getUint32(0);

export class BackupReader {
  private constructor(
    private readonly file: Blob,
    readonly header: BackupHeader,
    private readonly offsets: { from: number; length: number }[],
  ) {}

  static async read(file: Blob): Promise<BackupReader> {
    const start = new Uint8Array(await file.slice(0, MAGIC.length + 4).arrayBuffer());
    if (new TextDecoder().decode(start.slice(0, MAGIC.length)) !== MAGIC) throw new NotABackup();
    const headerLength = readUint32(start.slice(MAGIC.length));
    if (headerLength > LARGEST_HEADER) throw new DamagedBackup();
    let at = MAGIC.length + 4;
    const header = JSON.parse(new TextDecoder().decode(await slice(file, at, headerLength))) as BackupHeader;
    at += headerLength;

    const offsets = [];
    while (at < file.size) {
      const length = readUint32(await slice(file, at, 4));
      if (length < 28 || at + 4 + length > file.size) throw new DamagedBackup();
      offsets.push({ from: at + 4, length });
      at += 4 + length;
    }
    if (offsets.length !== header.parts || header.parts < 1) throw new DamagedBackup();
    return new BackupReader(file, header, offsets);
  }

  /** Throws DamagedBackup when a single byte of the part, or of the header, is different. */
  async part(key: CryptoKey, index: number): Promise<Bytes> {
    const { from, length } = this.offsets[index];
    const bytes = await slice(this.file, from, length);
    try {
      return await open(
        key,
        { iv: bytes.slice(0, 12), ciphertext: bytes.slice(12) },
        contextFor(this.header, index),
      );
    } catch {
      throw new DamagedBackup();
    }
  }
}

async function pipe(bytes: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
export const gzip = (text: string) => pipe(new TextEncoder().encode(text), new CompressionStream("gzip"));
export const gunzip = async (bytes: Bytes) =>
  new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")));

export type BackupData = Record<string, unknown> & {
  documents: { id: string; size: number; mode: "normal" | "locked"; title: string | null }[];
};

/** The number of rows of each kind, in the same form as the database's own data_counts(). */
export function countRows(data: BackupData): Record<string, number> {
  return Object.fromEntries(
    Object.entries(data).flatMap(([name, value]) => (Array.isArray(value) ? [[name, value.length]] : [])),
  );
}

