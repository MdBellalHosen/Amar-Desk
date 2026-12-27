"use client";

import { Camera, FileUp } from "lucide-react";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { UnlockForm } from "@/features/vault/unlock-form";
import type { VaultKeys } from "@/features/vault/types";
import { useVault } from "@/features/vault/vault-provider";
import { toBanglaDigits } from "@/lib/digits";
import { FILE_TYPES, formatSize, isImage, type MimeType, titleFromFileName } from "@/lib/files";
import { parseTags } from "@/lib/tags";
import { type DocumentDetails, DocumentFields } from "./document-fields";
import { LOCKED_FIRST } from "./types";
import { checkFile, compressImage, uploadDocument } from "./upload";

type Picked = { file: Blob; name: string; mimeType: MimeType; smaller: Blob | null };
type Mode = "normal" | "locked";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.heif,.docx,.xlsx";
const EMPTY: DocumentDetails = { title: "", category: "other", folder: "", tags: "", expiresOn: "" };

export function UploadForm({ keys, folders, onDone }: { keys: VaultKeys; folders: string[]; onDone: () => void }) {
  const { key } = useVault();
  const [picked, setPicked] = useState<Picked>();
  const [details, setDetails] = useState(EMPTY);
  const [chosenMode, setChosenMode] = useState<Mode>();
  const [compress, setCompress] = useState(true);
  const [error, setError] = useState<string>();
  const [progress, setProgress] = useState<number>();
  const [unlocking, setUnlocking] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const mode = chosenMode ?? (LOCKED_FIRST.includes(details.category) ? "locked" : "normal");
  const busy = progress !== undefined;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be picked again
    if (!file) return;
    setError(undefined);
    const checked = await checkFile(file);
    if ("error" in checked) return setError(checked.error);
    const smaller = isImage(checked.mimeType) ? await compressImage(file) : null;
    setPicked({ file, name: file.name, mimeType: checked.mimeType, smaller });
    setDetails((old) => ({
      ...old,
      title: old.title || titleFromFileName(file.name),
      category: old.category === "other" && isImage(checked.mimeType) ? "photo" : old.category,
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!picked) return setError("আগে একটা file বেছে নিন।");
    // Opening the camera or another app locks the vault, so it can be locked again by now.
    if (mode === "locked" && !key) return setUnlocking(true);

    setError(undefined);
    setProgress(0);
    const smaller = compress ? picked.smaller : null;
    const result = await uploadDocument(
      {
        file: smaller ?? picked.file,
        mimeType: smaller ? "image/jpeg" : picked.mimeType,
        title: details.title,
        tags: parseTags(details.tags),
        category: details.category,
        folder: details.folder,
        expiresOn: details.expiresOn,
        lockWith: mode === "locked" ? key : null,
      },
      setProgress,
    ).catch(() => ({ error: "Upload হয়নি। Internet দেখে আবার চাপুন।" }));
    setProgress(undefined);
    if ("error" in result) return setError(result.error);
    toast("Document রাখা হয়েছে");
    onDone();
  }

  const asksForKey = unlocking && !key;
  return (
    <div className="mt-4">
      {asksForKey && (
        <div className="space-y-4">
          <p className="text-muted-foreground">Locked document রাখতে vault খোলা লাগবে। File-টা ঠিকই আছে, আবার বাছতে হবে না।</p>
          <UnlockForm keys={keys} />
        </div>
      )}
      {/* Kept on the page while unlocking, so nothing typed is lost. */}
      <form method="post" onSubmit={submit} hidden={asksForKey} className="space-y-4">
        <input ref={fileInput} type="file" accept={ACCEPT} onChange={pick} className="sr-only" aria-label="File" tabIndex={-1} />
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={pick}
          className="sr-only"
          aria-label="Camera"
          tabIndex={-1}
        />
        {picked && (
          <div className="rounded-md border bg-background p-3">
            <p className="font-medium break-words">{picked.name}</p>
            <p className="text-sm text-muted-foreground">
              {FILE_TYPES[picked.mimeType].name}, {formatSize(picked.file.size)}
              {compress && picked.smaller && ` থেকে কমে ${formatSize(picked.smaller.size)}`}
            </p>
            {picked.smaller && (
              <label className="mt-1 flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={compress}
                  onChange={(event) => setCompress(event.target.checked)}
                  className="size-6 shrink-0 accent-primary"
                />
                ছবি ছোট করে রাখব
              </label>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant={picked ? "outline" : "default"} disabled={busy} className="px-2" onClick={() => fileInput.current?.click()}>
            <FileUp aria-hidden /> {picked ? "অন্য file" : "File বাছুন"}
          </Button>
          <Button variant="outline" disabled={busy} className="px-2" onClick={() => cameraInput.current?.click()}>
            <Camera aria-hidden /> ছবি তুলুন
          </Button>
        </div>
        {picked && (
          <>
            <DocumentFields
              details={details}
              folders={folders}
              onChange={(change) => setDetails((old) => ({ ...old, ...change }))}
            />
            <Choice
              legend="কীভাবে থাকবে"
              name="mode"
              options={[
                { value: "locked", label: "Locked" },
                { value: "normal", label: "Normal" },
              ]}
              value={mode}
              onChange={setChosenMode}
            />
            <p className="text-sm text-muted-foreground">
              {mode === "locked"
                ? "File, নাম আর tag এই device-এই encrypt হয়ে যাবে, খুলতে master password লাগবে। Category, folder ও মেয়াদ encrypt হয় না।"
                : "Private storage-এ থাকবে, শুধু login করে খোলা যাবে।"}
            </p>
          </>
        )}
        <FormError>{error}</FormError>
        {picked && (
          <Button type="submit" className="w-full" disabled={busy}>
            {!busy
              ? "Upload করুন"
              : progress === 0
                ? mode === "locked"
                  ? "Encrypt হচ্ছে…"
                  : "শুরু হচ্ছে…"
                : `Upload হচ্ছে ${toBanglaDigits(Math.floor(progress * 100))}%`}
          </Button>
        )}
      </form>
    </div>
  );
}
