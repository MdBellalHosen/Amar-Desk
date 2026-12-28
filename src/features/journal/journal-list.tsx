"use client";

import { ChevronRight, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { VaultKeys } from "@/features/vault/types";
import { VaultGate } from "@/features/vault/vault-gate";
import { openJournal } from "@/lib/crypto/records";
import { friendlyDate, weekdayName } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import type { JournalRow } from "./types";

type JournalListProps = { rows: JournalRow[]; keys: VaultKeys; today: string };

export function JournalList({ rows, keys, today }: JournalListProps) {
  return (
    <VaultGate keys={keys} note="ডায়েরির লেখা vault-এর চাবি দিয়ে বন্ধ করা। Vault খুললে তবেই পড়া যায়।">
      {(vaultKey) => <OpenList rows={rows} vaultKey={vaultKey} today={today} />}
    </VaultGate>
  );
}

function OpenList({ rows, vaultKey, today }: { rows: JournalRow[]; vaultKey: CryptoKey; today: string }) {
  const [texts, setTexts] = useState<Map<string, string | null>>();

  useEffect(() => {
    let current = true;
    void Promise.all(
      rows.map(async ({ id, version, entry_date, ...sealed }) => {
        const text = await openJournal(vaultKey, id, version, entry_date, sealed).catch(() => null);
        return [id, text] as const;
      }),
    ).then((pairs) => current && setTexts(new Map(pairs)));
    return () => {
      current = false;
    };
  }, [rows, vaultKey]);

  return (
    <>
      <div className="mb-6 px-4 md:px-0">
        <Button asChild className="w-full sm:w-auto">
          <Link href={`/journal/${today}`}>
            <PenLine aria-hidden /> আজকের কথা লিখুন
          </Link>
        </Button>
      </div>
      {rows.length === 0 && <p className="px-4 text-muted-foreground md:px-0">এই মাসে কিছু লেখা হয়নি।</p>}
      {rows.length > 0 && (
        <ul className="khata">
          {rows.map((row) => {
            const text = texts?.get(row.id);
            return (
              <li key={row.id}>
                <span aria-hidden className="text-lg font-semibold text-primary">
                  {toBanglaDigits(Number(row.entry_date.slice(8)))}
                </span>
                <Link href={`/journal/${row.entry_date}`} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm text-muted-foreground">
                      {friendlyDate(row.entry_date, today)}, {weekdayName(row.entry_date)}
                    </span>
                    <span className={text === null ? "block text-destructive" : "line-clamp-2"}>
                      {!texts ? "…" : text === null ? "এই লেখা খোলা যাচ্ছে না।" : text?.trim() || "(খালি)"}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <OtherDay today={today} />
    </>
  );
}

function OtherDay({ today }: { today: string }) {
  const router = useRouter();
  return (
    <form
      className="mt-7 flex items-end gap-3 px-4 md:px-0"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const date = String(new FormData(event.currentTarget).get("date"));
        if (date) router.push(`/journal/${date}`);
      }}
    >
      <Field label="অন্য দিনের কথা" className="flex-1 sm:flex-none">
        {(id) => <Input id={id} name="date" type="date" required max={today} />}
      </Field>
      <Button type="submit" variant="outline">
        খুলুন
      </Button>
    </form>
  );
}
