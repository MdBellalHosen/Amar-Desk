"use client";

import { Download, Lock, Pencil, Share, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import type { VaultKeys } from "@/features/vault/types";
import { UnlockForm } from "@/features/vault/unlock-form";
import { useVault } from "@/features/vault/vault-provider";
import type { Bytes } from "@/lib/crypto/bytes";
import { type DocumentMeta, openFile, sealDocumentMeta } from "@/lib/crypto/records";
import { friendlyDate } from "@/lib/dates";
import { downloadName, FILE_TYPES, formatSize, isImage, isMimeType, readBytes } from "@/lib/files";
import { parseTags } from "@/lib/tags";
import { documentUrl, trashDocument, updateDocument } from "./actions";
import { type DocumentDetails, DocumentFields } from "./document-fields";
import { PdfPages } from "./pdf-pages";
import { CATEGORIES, type DocumentRow } from "./types";
import { useNames } from "./use-names";

type DocumentViewProps = { row: DocumentRow; keys: VaultKeys; folders: string[]; today: string };

export function DocumentView({ row, keys, folders, today }: DocumentViewProps) {
  const { key } = useVault();
  const [rows] = useStable(row);
  const [{ meta }] = useNames(rows);

  if (row.mode === "locked" && !key) {
    return (
      <div className="mx-auto max-w-md px-4 md:px-0">
        <h1 className="mb-1 flex items-center gap-2 text-2xl font-semibold">
          <Lock aria-hidden className="size-5 text-primary" /> Locked document
        </h1>
        <p className="mb-5 text-muted-foreground">
          {CATEGORIES[row.category]}, {formatSize(row.size)}। দেখতে vault খুলুন।
        </p>
        <UnlockForm keys={keys} />
      </div>
    );
  }
  if (!meta) return <p className="px-4 text-muted-foreground md:px-0">খুলছে…</p>;
  // A new key on every version: the forms inside start again from the saved values.
  return (
    <OpenDocument
      key={row.version}
      row={row}
      meta={meta}
      vaultKey={row.mode === "locked" ? key : null}
      folders={folders}
      today={today}
    />
  );
}

/** The same array until the row really changes, so names are not decrypted again on every render. */
function useStable(row: DocumentRow): [DocumentRow[]] {
  const [kept, setKept] = useState([row]);
  if (kept[0] !== row) {
    setKept([row]);
    return [[row]];
  }
  return [kept];
}

type OpenDocumentProps = {
  row: DocumentRow;
  meta: DocumentMeta;
  vaultKey: CryptoKey | null;
  folders: string[];
  today: string;
};

function OpenDocument({ row, meta, vaultKey, folders, today }: OpenDocumentProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { bytes, error } = useFile(row, vaultKey);
  const trashing = useSubmit(trashDocument, () => {
    toast("Trash-এ গেছে, ৩০ দিন থাকবে", () => void trashDocument({ id: row.id, trashed: false }));
    router.push("/documents");
  });
  const type = isMimeType(meta.mimeType) ? meta.mimeType : "application/pdf";
  const fileName = downloadName(meta.title, type);

  function download() {
    const url = URL.createObjectURL(new Blob([bytes!], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** On an iPhone this is the way to Files, Print, WhatsApp and the rest. */
  async function share() {
    const file = new File([bytes!], fileName, { type });
    await navigator.share({ files: [file] }).catch(() => {});
  }
  const canShare =
    bytes !== undefined &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File(["x"], fileName, { type })] });

  return (
    <>
      <header className="mb-4 px-4 md:px-0">
        <h1 className="text-2xl font-semibold break-words">{meta.title}</h1>
        <p className="text-muted-foreground">
          {[CATEGORIES[row.category], row.folder, FILE_TYPES[type].name, formatSize(row.size), row.mode === "locked" && "Locked"]
            .filter(Boolean)
            .join(", ")}
        </p>
        {row.expires_on && (
          <p className={row.expires_on < today ? "text-destructive" : "text-muted-foreground"}>
            {row.expires_on < today ? "মেয়াদ শেষ হয়েছে" : "মেয়াদ"} {friendlyDate(row.expires_on, today)}
          </p>
        )}
        {meta.tags.length > 0 && <p className="text-muted-foreground">Tag: {meta.tags.join(", ")}</p>}
      </header>

      <div className="mb-5">
        {error ? (
          <div className="px-4 md:px-0">
            <FormError>{error}</FormError>
          </div>
        ) : !bytes ? (
          <p className="px-4 text-muted-foreground md:px-0">File আসছে…</p>
        ) : isImage(type) ? (
          <Picture bytes={bytes} type={type} title={meta.title} />
        ) : type === "application/pdf" ? (
          <PdfPages bytes={bytes} />
        ) : (
          <p className="px-4 text-muted-foreground md:px-0">{FILE_TYPES[type].name} এখানে দেখানো যায় না। নামিয়ে খুলুন।</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 px-4 md:px-0">
        {canShare && (
          <Button size="sm" onClick={share}>
            <Share aria-hidden /> Share বা Files-এ রাখুন
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={!bytes} onClick={download}>
          <Download aria-hidden /> নামান
        </Button>
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <Pencil aria-hidden /> বদলান
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive"
          disabled={trashing.pending}
          onClick={() => trashing.submit({ id: row.id, trashed: true })}
        >
          <Trash2 aria-hidden /> Trash-এ দিন
        </Button>
      </div>
      <div className="mt-3 px-4 md:px-0">
        <FormError>{trashing.error}</FormError>
      </div>

      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent title="Document বদলান">
          <EditForm row={row} meta={meta} vaultKey={vaultKey} folders={folders} onDone={() => setEditing(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Downloads with a 60-second address. A locked file is decrypted here and stays in memory. */
function useFile(row: DocumentRow, vaultKey: CryptoKey | null) {
  const { id, file_iv } = row;
  const [bytes, setBytes] = useState<Bytes>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      const address = await documentUrl({ id });
      if ("error" in address) return setError(address.error);
      const response = await fetch(address.url, { signal: abort.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`Download failed: ${response.status}`);
      const received = await readBytes(await response.blob());
      const opened = vaultKey
        ? await openFile(vaultKey, id, received, file_iv!).catch(() => null)
        : received;
      if (abort.signal.aborted) return;
      if (opened) setBytes(opened);
      else setError("File খোলা গেল না। Storage-এ কেউ বদলেছে বা নষ্ট হয়েছে।");
    })().catch(() => {
      if (!abort.signal.aborted) setError("File আনা গেল না। Internet দেখে page refresh করুন।");
    });
    return () => abort.abort();
  }, [id, file_iv, vaultKey]);
  return { bytes, error };
}

function Picture({ bytes, type, title }: { bytes: Bytes; type: string; title: string }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([bytes], { type }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address exists only in the browser
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes, type]);
  if (failed) {
    return <p className="px-4 text-muted-foreground md:px-0">এই browser HEIC দেখাতে পারে না। iPhone-এ খুলুন বা নামান।</p>;
  }
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a private file from memory, nothing to optimise
  return <img src={url} alt={title} onError={() => setFailed(true)} className="mx-auto max-h-[70dvh] w-auto max-w-full" />;
}

type EditFormProps = {
  row: DocumentRow;
  meta: DocumentMeta;
  vaultKey: CryptoKey | null;
  folders: string[];
  onDone: () => void;
};

function EditForm({ row, meta, vaultKey, folders, onDone }: EditFormProps) {
  const [details, setDetails] = useState<DocumentDetails>({
    title: meta.title,
    category: row.category,
    folder: row.folder ?? "",
    tags: meta.tags.join(", "),
    expiresOn: row.expires_on ?? "",
  });
  const saving = useSubmit(
    async (next: DocumentDetails) => {
      const version = row.version + 1;
      const shared = {
        id: row.id,
        version,
        category: next.category,
        folder: next.folder,
        expires_on: next.expiresOn,
      };
      const tags = parseTags(next.tags);
      if (!vaultKey) return updateDocument({ ...shared, mode: "normal", title: next.title, tags });
      const sealed = { title: next.title.trim(), mimeType: meta.mimeType, tags };
      return updateDocument({
        ...shared,
        mode: "locked",
        meta: await sealDocumentMeta(vaultKey, row.id, version, sealed),
      });
    },
    () => {
      toast("বদল save হয়েছে");
      onDone();
    },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!details.title.trim()) return saving.setError("Document-এর নাম দিন।");
    saving.submit(details);
  }

  return (
    <form method="post" onSubmit={submit} className="mt-4 space-y-4">
      <DocumentFields
        details={details}
        folders={folders}
        onChange={(change) => setDetails((old) => ({ ...old, ...change }))}
      />
      <FormError>{saving.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
    </form>
  );
}
