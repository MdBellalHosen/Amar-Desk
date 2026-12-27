import { sealDocumentMeta, sealFile } from "@/lib/crypto/records";
import { detectType, isImage, MAX_FILE_BYTES, type MimeType, readBytes } from "@/lib/files";
import { finishUpload, startUpload } from "./actions";
import type { DocumentCategory } from "./types";

export type NewDocument = {
  file: Blob;
  mimeType: MimeType;
  title: string;
  tags: string[];
  category: DocumentCategory;
  folder: string;
  expiresOn: string;
  /** Given: encrypted here, before anything is sent. Null: a normal document. */
  lockWith: CryptoKey | null;
};

/** Reads the type from the file itself. Returns a message when the app cannot take the file. */
export async function checkFile(file: File): Promise<{ mimeType: MimeType } | { error: string }> {
  if (file.size === 0) return { error: "File-টা খালি।" };
  const start = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const mimeType = detectType(start, file.name);
  if (!mimeType) return { error: "শুধু PDF, JPG, PNG, HEIC, DOCX ও XLSX রাখা যায়।" };
  if (file.size > MAX_FILE_BYTES && !isImage(mimeType)) return { error: "File ২০ MB-র বেশি। ছোট করে আবার দিন।" };
  return { mimeType };
}

const LONGEST_SIDE = 2200; // enough to read a full page of small print

/** A smaller JPG of a photo, turned the right way up and without its location. Null: no gain, or it failed. */
export async function compressImage(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff"; // a transparent PNG would turn black in a JPG
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return smaller && smaller.size < file.size ? smaller : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The same request as Supabase's own uploadToSignedUrl, but with progress. */
export function sendFile(
  { url, key }: { url: string; key: string },
  body: Blob,
  onProgress: (share: number) => void = () => {},
  replace = false,
): Promise<boolean> {
  return new Promise((resolve) => {
    const form = new FormData();
    form.append("cacheControl", "0");
    form.append("", body);
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("apikey", key);
    request.setRequestHeader("x-upsert", String(replace));
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => resolve(request.status >= 200 && request.status < 300);
    request.onerror = request.onabort = request.ontimeout = () => resolve(false);
    request.send(form);
  });
}

export async function uploadDocument(
  document: NewDocument,
  onProgress: (share: number) => void = () => {},
): Promise<{ id: string } | { error: string }> {
  const { file, mimeType, title, tags, category, folder, expiresOn, lockWith } = document;
  if (file.size > MAX_FILE_BYTES) return { error: "File ২০ MB-র বেশি। ছোট করে আবার দিন।" };
  const id = crypto.randomUUID();
  const shared = { id, size: file.size, category, folder, expires_on: expiresOn };

  let body = new Blob([file], { type: mimeType });
  let started: Awaited<ReturnType<typeof startUpload>>;
  if (lockWith) {
    if (!title.trim()) return { error: "Document-এর নাম দিন।" };
    const sealed = await sealFile(lockWith, id, await readBytes(file));
    const meta = await sealDocumentMeta(lockWith, id, 1, { title: title.trim(), mimeType, tags });
    body = new Blob([sealed.ciphertext], { type: "application/octet-stream" });
    started = await startUpload({ ...shared, mode: "locked", file_iv: sealed.iv, meta });
  } else {
    started = await startUpload({ ...shared, mode: "normal", title, mime_type: mimeType, tags });
  }
  if ("error" in started) return started;

  if (!(await sendFile(started, body, onProgress))) {
    return { error: "Upload মাঝপথে থেমে গেছে। Internet দেখে আবার চাপুন।" };
  }
  const finished = await finishUpload({ id });
  return finished.error ? { error: finished.error } : { id };
}
