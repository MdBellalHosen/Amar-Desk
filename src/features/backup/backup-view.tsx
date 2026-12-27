"use client";

import { CircleCheck, Download, FileUp, Share } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { discardWaiting } from "@/features/documents/actions";
import type { VaultKeys } from "@/features/vault/types";
import { UnlockForm } from "@/features/vault/unlock-form";
import { useVault } from "@/features/vault/vault-provider";
import { type BackupData, BackupReader, countRows, DamagedBackup, NotABackup } from "@/lib/backup/format";
import { friendlyDate, todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatSize } from "@/lib/files";
import { canShareFile, downloadFile, shareFile } from "@/lib/save-file";
import { backupSaved } from "./actions";
import { describeCounts } from "./labels";
import { checkBackup, createBackup, type Progress, restoreBackup } from "./run";

const TYPE = "application/octet-stream";

function useProgress() {
  const [text, setText] = useState<string>();
  const report: Progress = (step, done, total) => {
    const count = total > 1 ? ` ${toBanglaDigits(done + 1)}/${toBanglaDigits(total)}` : "";
    setText({ data: "Data", files: `File${count}`, check: `যাচাই${count}` }[step]);
  };
  return { text, report, clear: () => setText(undefined) };
}

type CreateBackupProps = { keys: VaultKeys; fileBytes: number };

export function CreateBackup({ keys, fileBytes }: CreateBackupProps) {
  const { key } = useVault();
  const [withFiles, setWithFiles] = useState(true);
  const [made, setMade] = useState<Awaited<ReturnType<typeof createBackup>> & { withFiles: boolean }>();
  const [error, setError] = useState<string>();
  const progress = useProgress();

  // A finished backup stays on the screen even if the vault locks: it is encrypted.
  if (made) {
    const saved = () => {
      toast("Backup রাখা হয়েছে");
      void backupSaved({ withFiles: made.withFiles });
    };
    return (
      <div className="space-y-3">
        <p className="flex gap-2.5">
          <CircleCheck aria-hidden className="mt-0.5 size-5.5 shrink-0 text-primary" />
          <span>
            Backup তৈরি, আর খুলে মিলিয়েও দেখা হয়েছে।
            <span className="block text-muted-foreground">
              {describeCounts(made.counts)}। {formatSize(made.blob.size)}।
            </span>
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          {canShareFile(made.name, TYPE) && (
            <Button onClick={async () => (await shareFile(made.blob, made.name)) && saved()}>
              <Share aria-hidden /> Files বা Drive-এ রাখুন
            </Button>
          )}
          <Button
            variant={canShareFile(made.name, TYPE) ? "outline" : "default"}
            onClick={() => {
              downloadFile(made.blob, made.name);
              saved();
            }}
          >
            <Download aria-hidden /> নামান
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          এই ফোনের বাইরে কোথাও রাখুন। খুলতে আজকের master password বা recovery key লাগবে।
        </p>
      </div>
    );
  }

  if (!key) {
    return (
      <div className="max-w-md space-y-4">
        <p className="text-muted-foreground">Backup encrypt করতে vault খোলা লাগবে।</p>
        <UnlockForm keys={keys} />
      </div>
    );
  }

  async function make() {
    setError(undefined);
    try {
      setMade({ ...(await createBackup({ vaultKey: key!, keys, withFiles, onProgress: progress.report })), withFiles });
    } catch {
      setError("Backup শেষ করা যায়নি। Internet দেখে আবার চাপুন।");
    }
    progress.clear();
  }

  return (
    <div className="space-y-3">
      {fileBytes > 0 && (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={withFiles}
            onChange={(event) => setWithFiles(event.target.checked)}
            className="size-6 shrink-0 accent-primary"
          />
          Document-এর file-ও থাকবে ({formatSize(fileBytes)})
        </label>
      )}
      <FormError>{error}</FormError>
      <Button className="w-full sm:w-auto" disabled={progress.text !== undefined} onClick={make}>
        {progress.text ? `${progress.text}…` : "Backup বানান"}
      </Button>
    </div>
  );
}

/** For when that backup is gone too. */
export function DiscardWaiting() {
  const { submit, error, pending } = useSubmit(discardWaiting, () => toast("বাদ দেওয়া হয়েছে"));
  return (
    <div className="mt-4 max-w-md">
      <ConfirmButton
        label="ওই backup আর নেই, বাকিগুলো বাদ দিন"
        question="যে document-গুলোর file আসেনি, সেগুলো আর ফেরানো যাবে না। বাদ দেবেন?"
        confirm="হ্যাঁ, বাদ দিন"
        disabled={pending}
        onConfirm={() => submit(undefined)}
      />
      <FormError>{error}</FormError>
    </div>
  );
}

type OpenedBackup = { reader: BackupReader; key: CryptoKey; data: BackupData };
type RestoreProps = { databaseIsEmpty: boolean; filesWaiting: number };

export function CheckAndRestore({ databaseIsEmpty, filesWaiting }: RestoreProps) {
  const router = useRouter();
  const vault = useVault();
  const [reader, setReader] = useState<BackupReader>();
  const [opened, setOpened] = useState<OpenedBackup>();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string>();
  const [sure, setSure] = useState(false);
  const progress = useProgress();
  const busy = progress.text !== undefined;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(undefined);
    setOpened(undefined);
    setSure(false);
    try {
      setReader(await BackupReader.read(file));
    } catch (failure) {
      setReader(undefined);
      setError(failure instanceof NotABackup ? "এটা Amar Desk-এর backup file নয়।" : "Backup file-টা নষ্ট বা অসম্পূর্ণ।");
    }
  }

  async function check(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    progress.report("check", 0, 1);
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const { unlockWithMasterPassword, unlockWithRecoveryKey } = await import("@/lib/crypto/vault-key");
      const { parseRecoveryKey } = await import("@/lib/crypto/recovery-key");
      const { master, recovery } = reader!.header.keys;
      const key = (await parseRecoveryKey(secret))
        ? await unlockWithRecoveryKey(secret, recovery)
        : await unlockWithMasterPassword(secret, master);
      setOpened({ reader: reader!, key, data: await checkBackup(reader!, key, progress.report) });
      setSecret("");
    } catch (failure) {
      setError(
        failure instanceof DamagedBackup
          ? "Password ঠিক আছে, কিন্তু file-এর ভেতরটা নষ্ট। অন্য একটা backup ব্যবহার করুন।"
          : "মেলেনি। Backup নেওয়ার দিনের master password, অথবা recovery key দিন।",
      );
    }
    progress.clear();
  }

  async function restore() {
    setError(undefined);
    const result = await restoreBackup({ ...opened!, databaseIsEmpty, onProgress: progress.report }).catch(() => ({
      error: "মাঝপথে থেমে গেছে। Internet দেখে আবার চাপুন।",
    }));
    progress.clear();
    router.refresh();
    if (result.error) return setError(result.error);
    vault.lock(); // the vault now has the keys from the backup
    toast("সব ফিরে এসেছে");
    router.push("/");
  }

  const canRestore = databaseIsEmpty || filesWaiting > 0;
  return (
    <div className="max-w-md space-y-4">
      <label className="relative inline-flex min-h-11 items-center gap-2 rounded-md border border-input bg-card px-4 font-medium has-focus-visible:outline-2">
        <FileUp aria-hidden className="size-5" />
        {reader ? "অন্য file বাছুন" : "Backup file বাছুন"}
        <input type="file" onChange={pick} disabled={busy} className="sr-only" />
      </label>

      {reader && !opened && (
        <form method="post" onSubmit={check} className="space-y-4">
          <p>Backup নেওয়া হয়েছিল {friendlyDate(todayInDhaka(new Date(reader.header.createdAt)), todayInDhaka())}।</p>
          <PasswordField
            label="সেই দিনের master password বা recovery key"
            autoComplete="off"
            data-1p-ignore
            required
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
          <Button type="submit" disabled={busy}>
            {progress.text ? `${progress.text}…` : "খুলে পরীক্ষা করুন"}
          </Button>
        </form>
      )}

      {opened && (
        <div className="space-y-3">
          <p className="flex gap-2.5">
            <CircleCheck aria-hidden className="mt-0.5 size-5.5 shrink-0 text-primary" />
            <span>
              Backup ঠিক আছে, পুরোটা খোলা গেছে।
              <span className="block text-muted-foreground">{describeCounts(countRows(opened.data))}।</span>
            </span>
          </p>
          {!canRestore ? (
            <p className="text-muted-foreground">
              এই account-এ data আছে, তাই এখানে ফেরানো যাবে না। এতে এখনকার কিছু মুছে যাওয়ার ভয় থাকে না।
            </p>
          ) : !sure ? (
            <Button onClick={() => setSure(true)}>এই account-এ ফেরান</Button>
          ) : (
            <div className="rounded-md border p-3">
              <p>ফেরানোর পর vault খুলতে backup-এর master password আর recovery key লাগবে, এখনকারটা নয়।</p>
              <Button className="mt-3 w-full" disabled={busy} onClick={restore}>
                {progress.text ? `${progress.text}…` : "বুঝেছি, ফেরান"}
              </Button>
            </div>
          )}
        </div>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
