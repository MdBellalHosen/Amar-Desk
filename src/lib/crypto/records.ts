import { open, seal } from "./aead";
import { type Bytes, fromBase64, toBase64, utf8 } from "./bytes";

// What the Vault Key encrypts. Each kind of record has its own context, tied to its id and
// version, so the server cannot swap two records or pass one kind off as another.

export type SealedText = { ciphertext: string; iv: string };

const BLOCK = 256;

/** Spaces after JSON are ignored when it is read. They hide how long a password is. */
function pad(json: string): Bytes {
  const length = utf8(json).length;
  return utf8(json + " ".repeat(Math.ceil((length + 1) / BLOCK) * BLOCK - length));
}

async function sealJson(key: CryptoKey, value: unknown, context: string): Promise<SealedText> {
  const { ciphertext, iv } = await seal(key, pad(JSON.stringify(value)), context);
  return { ciphertext: toBase64(ciphertext), iv: toBase64(iv) };
}

async function openJson<T>(key: CryptoKey, sealed: SealedText, context: string): Promise<T> {
  const bytes = await open(
    key,
    { ciphertext: fromBase64(sealed.ciphertext), iv: fromBase64(sealed.iv) },
    context,
  );
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

export type VaultItem = {
  site: string;
  username: string;
  password: string;
  url: string;
  note: string;
  category: string;
  tags: string[];
  passwordChangedOn: string;
};

const itemContext = (id: string, version: number) => `amar-desk/vault-item/v1/${id}/${version}`;
export const sealItem = (key: CryptoKey, id: string, version: number, item: VaultItem) =>
  sealJson(key, item, itemContext(id, version));
export const openItem = (key: CryptoKey, id: string, version: number, sealed: SealedText) =>
  openJson<VaultItem>(key, sealed, itemContext(id, version));

export type DocumentMeta = { title: string; mimeType: string; tags: string[] };

const metaContext = (id: string, version: number) => `amar-desk/document-meta/v1/${id}/${version}`;
export const sealDocumentMeta = (key: CryptoKey, id: string, version: number, meta: DocumentMeta) =>
  sealJson(key, meta, metaContext(id, version));
export const openDocumentMeta = (key: CryptoKey, id: string, version: number, sealed: SealedText) =>
  openJson<DocumentMeta>(key, sealed, metaContext(id, version));

/** The day is part of what is authenticated too: an entry cannot be moved to another day. */
const journalContext = (id: string, version: number, date: string) => `amar-desk/journal/v1/${id}/${version}/${date}`;
export const sealJournal = (key: CryptoKey, id: string, version: number, date: string, text: string) =>
  sealJson(key, { text }, journalContext(id, version, date));
export const openJournal = async (key: CryptoKey, id: string, version: number, date: string, sealed: SealedText) =>
  (await openJson<{ text: string }>(key, sealed, journalContext(id, version, date))).text;

const fileContext = (id: string) => `amar-desk/document-file/v1/${id}`;
export async function sealFile(key: CryptoKey, id: string, file: Bytes) {
  const { ciphertext, iv } = await seal(key, file, fileContext(id));
  return { ciphertext, iv: toBase64(iv) };
}
export const openFile = (key: CryptoKey, id: string, ciphertext: Bytes, iv: string) =>
  open(key, { ciphertext, iv: fromBase64(iv) }, fileContext(id));
