"use client";

import { FileUp } from "lucide-react";
import Link from "next/link";
import { type ChangeEvent, useState, useTransition } from "react";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { type Columns, FIELDS, type Field as FieldName, guessColumns, parseCsv, toEntries } from "@/lib/csv-import";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";
import { importEntries } from "./actions";
import type { MoneyChoices } from "./types";

const LABELS: Record<FieldName, string> = {
  date: "তারিখ",
  amount: "টাকা (এক column)",
  income: "আয় বা Credit",
  expense: "ব্যয় বা Debit",
  type: "ধরন (আয়/ব্যয়)",
  category: "Category",
  account: "Account",
  note: "Note",
};

type Sheet = { name: string; header: string[]; rows: string[][] };

export function ImportForm({ choices, today }: { choices: MoneyChoices; today: string }) {
  const [file, setFile] = useState<Sheet>();
  const [columns, setColumns] = useState<Columns>();
  const [account, setAccount] = useState(choices.lastAccountId ?? choices.accounts[0].id);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ added: number; already: number }>();
  const [pending, startTransition] = useTransition();

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    setError(undefined);
    setResult(undefined);
    if (picked.size > 5 * 1024 * 1024) return setError("File ৫ MB-র বেশি। ভাগ করে দিন।");
    const [header, ...rows] = parseCsv(await picked.text());
    if (!header || rows.length === 0 || header.length < 2) {
      setFile(undefined);
      return setError("এটা CSV মনে হচ্ছে না। Excel file হলে আগে “Save as CSV” করুন।");
    }
    setFile({ name: picked.name, header, rows });
    setColumns(guessColumns(header));
  }

  const parsed = file && columns ? toEntries(file.rows, columns) : undefined;

  function submit() {
    startTransition(async () => {
      setError(undefined);
      const done = await importEntries({ account_id: account, entries: parsed!.entries }).catch(() => ({
        error: "Server-এ পৌঁছানো যাচ্ছে না। Internet দেখে আবার চাপুন।",
      }));
      if ("error" in done) return setError(done.error);
      setResult(done);
      setFile(undefined);
    });
  }

  return (
    <div className="max-w-xl space-y-5 px-4 md:px-0">
      {result && (
        <p role="status">
          {toBanglaDigits(result.added)}টা entry যোগ হয়েছে।
          {result.already > 0 && ` ${toBanglaDigits(result.already)}টা আগে থেকেই ছিল, তাই বাদ গেছে।`}{" "}
          <Link href="/money" className="font-medium text-primary">
            Money-তে দেখুন
          </Link>
        </p>
      )}
      <label className="relative inline-flex min-h-12 items-center gap-2 rounded-md bg-primary px-5 font-medium text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        <FileUp aria-hidden className="size-5" />
        {file ? "অন্য file বাছুন" : "CSV file বাছুন"}
        <input type="file" accept=".csv,text/csv,text/plain" onChange={pick} className="sr-only" />
      </label>

      {file && columns && parsed && (
        <>
          <fieldset>
            <legend className="mb-1 font-medium">{file.name}: কোন column-এ কী আছে</legend>
            <div className="grid grid-cols-2 gap-3">
              {FIELDS.map((field) => (
                <Field key={field} label={LABELS[field]}>
                  {(id) => (
                    <Select
                      id={id}
                      value={columns[field]}
                      onChange={(event) => setColumns({ ...columns, [field]: Number(event.target.value) })}
                    >
                      <option value={-1}>নেই</option>
                      {file.header.map((name, index) => (
                        <option key={index} value={index}>
                          {name || `Column ${index + 1}`}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              ))}
            </div>
          </fieldset>
          <Field label="কোন account-এ যাবে" hint="File-এ account-এর নাম থাকলে আর এখানকার নামের সঙ্গে মিললে, সেটাতেই যাবে।">
            {(id) => (
              <Select id={id} value={account} onChange={(event) => setAccount(event.target.value)}>
                {choices.accounts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <section aria-label="যা যোগ হবে">
            <p className="font-medium">{toBanglaDigits(parsed.entries.length)}টা entry পাওয়া গেছে</p>
            {parsed.skipped > 0 && (
              <p className="text-muted-foreground">
                {toBanglaDigits(parsed.skipped)}টা transfer বা adjustment বাদ যাবে, এগুলো আয় বা ব্যয় নয়।
              </p>
            )}
            {parsed.problems.length > 0 && (
              <p className="text-destructive">
                {toBanglaDigits(parsed.problems.length)}টা লাইন পড়া যায়নি: লাইন{" "}
                {toBanglaDigits(parsed.problems.slice(0, 8).join(", "))}
                {parsed.problems.length > 8 && " ..."}। তারিখ বা টাকার column ঠিক আছে কি না দেখুন।
              </p>
            )}
            {parsed.entries.length > 0 && (
              <ul className="mt-2 divide-y border-y">
                {parsed.entries.slice(0, 5).map((entry, index) => (
                  <li key={index} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate">{entry.category || entry.note || "নাম ছাড়া"}</span>
                      <span className="text-sm text-muted-foreground">{friendlyDate(entry.occurred_on, today)}</span>
                    </span>
                    <span className={entry.type === "income" ? "font-medium text-primary" : "font-medium"}>
                      {entry.type === "income" ? "+" : "−"}
                      {formatTaka(entry.amount_minor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {parsed.entries.length > 5 && (
              <p className="mt-1 text-sm text-muted-foreground">প্রথম ৫টা দেখানো হলো।</p>
            )}
          </section>
          <Button disabled={pending || parsed.entries.length === 0} className="w-full" onClick={submit}>
            {pending ? "যোগ হচ্ছে…" : "সব যোগ করুন"}
          </Button>
        </>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
