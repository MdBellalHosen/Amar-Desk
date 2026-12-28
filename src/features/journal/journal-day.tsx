"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { toast } from "@/components/toast";
import { AUTOSAVE_TEXT, useAutosave } from "@/components/use-autosave";
import type { VaultKeys } from "@/features/vault/types";
import { VaultGate } from "@/features/vault/vault-gate";
import { openJournal, sealJournal } from "@/lib/crypto/records";
import { monthOf } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { deleteJournalEntry, refreshJournal, saveJournalEntry } from "./actions";
import { type JournalRow, LONGEST_ENTRY } from "./types";

type JournalDayProps = { date: string; row: JournalRow | null; keys: VaultKeys };

export function JournalDay({ date, row, keys }: JournalDayProps) {
  // The vault may lock while this page is open. What was saved since the page loaded is kept here,
  // encrypted, so opening the vault again shows the newest text and not the one from the start.
  const [saved, setSaved] = useState<JournalRow | null>(null);
  const newest = saved && saved.version > (row?.version ?? 0) ? saved : row;
  return (
    <VaultGate keys={keys} note="পড়তে বা লিখতে আগে vault খুলুন।">
      {(vaultKey) => <Opened date={date} row={newest} vaultKey={vaultKey} onSaved={setSaved} />}
    </VaultGate>
  );
}

type OpenedProps = { date: string; row: JournalRow | null; vaultKey: CryptoKey; onSaved: (row: JournalRow) => void };

/** Decrypts once, and then hands over to the editor. */
function Opened({ row: latest, ...props }: OpenedProps) {
  const [row] = useState(latest);
  const [text, setText] = useState<string | null | undefined>(row ? undefined : "");
  const { vaultKey, date } = props;
  useEffect(() => {
    if (!row) return;
    let current = true;
    void openJournal(vaultKey, row.id, row.version, date, row)
      .catch(() => null)
      .then((opened) => current && setText(opened));
    return () => {
      current = false;
    };
  }, [row, vaultKey, date]);

  if (text === undefined) return <p className="px-4 text-muted-foreground md:px-0">খোলা হচ্ছে…</p>;
  if (text === null) {
    return (
      <p className="px-4 text-destructive md:px-0">
        এই লেখা খোলা যাচ্ছে না। হয় database-এ বদলে গেছে, নয় অন্য vault-এর চাবি দিয়ে লেখা। Backup থাকলে সেখান থেকে দেখুন।
      </p>
    );
  }
  return <Editor {...props} row={row} initial={text} />;
}

function Editor({ date, row, initial, vaultKey, onSaved }: OpenedProps & { initial: string }) {
  const router = useRouter();
  const [id] = useState(() => row?.id ?? crypto.randomUUID());
  const [text, setText] = useState(initial);
  const { status, change, stop, isSaved } = useAutosave<string>({
    version: row?.version ?? 0,
    save: async (next, version) => {
      const sealed = await sealJournal(vaultKey, id, version, date, next);
      const result = await saveJournalEntry({ id, version, entry_date: date, ...sealed });
      if (!result.error && !result.conflict) onSaved({ id, version, entry_date: date, ...sealed });
      return result;
    },
    onLeave: refreshJournal,
  });

  async function remove() {
    stop();
    if (isSaved()) {
      const result = await deleteJournalEntry({ id }).catch(() => ({ error: "মোছা যায়নি। আবার চেষ্টা করুন।" }));
      if (result.error) return toast(result.error);
    }
    toast("মোছা হয়েছে");
    router.replace(`/journal?month=${monthOf(date)}`);
  }

  return (
    <div className="px-4 md:px-0">
      <p
        role="status"
        className={cn("mb-2 text-sm text-muted-foreground", (status === "failed" || status === "conflict") && "text-destructive")}
      >
        {AUTOSAVE_TEXT[status]}
      </p>
      <textarea
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          change(event.target.value);
        }}
        aria-label="আজকের লেখা"
        placeholder="দিনটা কেমন গেল?"
        maxLength={LONGEST_ENTRY}
        autoFocus={!row}
        className="field-sizing-content min-h-[50dvh] w-full rounded-md border border-input bg-card px-3.5 py-3 text-base leading-relaxed"
      />
      <div className="mt-5">
        <ConfirmButton label="এই দিনের লেখা মুছুন" question="এটা আর ফেরানো যাবে না। মুছবেন?" onConfirm={() => void remove()} />
      </div>
    </div>
  );
}
