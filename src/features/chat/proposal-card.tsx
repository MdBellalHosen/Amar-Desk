"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { STATUS_LABELS } from "@/features/attendance/types";
import { REPEATS } from "@/features/tasks/types";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";
import { confirmProposal, dismissProposal } from "./actions";
import type { Proposal, ProposalPayload } from "./types";

type Row = [label: string, value: string];

/** Everything that will be saved, in words. Nothing may be saved that is not on the card. */
function describe(payload: ProposalPayload, today: string): { title: string; rows: Row[]; button: string } {
  const day = (date: string) => friendlyDate(date, today);
  switch (payload.kind) {
    case "entry":
      return {
        title: `${payload.type === "income" ? "আয়" : "ব্যয়"} ${formatTaka(payload.amount_minor)}`,
        rows: [
          ["Category", payload.category ?? "নেই"],
          ["Account", payload.account],
          ["তারিখ", day(payload.occurred_on)],
          ...(payload.note ? [["Note", payload.note] as Row] : []),
        ],
        button: "Save করুন",
      };
    case "attendance":
      return {
        title: `${payload.place}: ${STATUS_LABELS[payload.status]}`,
        rows: [
          ["তারিখ", day(payload.date)],
          ...(payload.session_no > 1 ? [["Class", `${toBanglaDigits(payload.session_no)} নম্বর`] as Row] : []),
        ],
        button: "হাজিরা দিন",
      };
    case "task":
      return {
        title: payload.title,
        rows: [
          ["তারিখ", payload.due_on ? day(payload.due_on) : "নেই"],
          ...(payload.due_time ? [["সময়", toBanglaDigits(payload.due_time)] as Row] : []),
          ...(payload.repeat_rule ? [["বারবার", REPEATS[payload.repeat_rule]] as Row] : []),
        ],
        button: payload.due_time ? "Reminder রাখুন" : "Task রাখুন",
      };
    case "task_done":
      return { title: payload.title, rows: [["কাজটা", "শেষ হিসেবে দাগ দেওয়া হবে"]], button: "শেষ করুন" };
    case "bill_paid":
      return {
        title: `${payload.bill} ${formatTaka(payload.amount_minor)}`,
        rows: [
          ["শেষ তারিখ", day(payload.due)],
          ["Account", payload.account],
          ["দেওয়ার দিন", day(payload.paid_on)],
        ],
        button: "দেওয়া হয়েছে",
      };
  }
}

export function ProposalCard({ proposal, today }: { proposal: Proposal; today: string }) {
  const [status, setStatus] = useState(proposal.status);
  const saving = useSubmit(confirmProposal, () => setStatus("saved"));
  const dropping = useSubmit(dismissProposal, () => setStatus("dismissed"));
  const { title, rows, button } = describe(proposal.payload, today);
  const busy = saving.pending || dropping.pending;

  return (
    <section aria-label={title} className="max-w-md rounded-md border bg-card">
      <p className="border-b px-4 py-2.5 text-lg font-semibold">{title}</p>
      <dl className="px-4 py-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t px-4 py-3">
        {status === "waiting" ? (
          <>
            <FormError>{saving.error ?? dropping.error}</FormError>
            <div className="flex gap-2">
              <Button size="sm" className="flex-1" disabled={busy} onClick={() => saving.submit({ id: proposal.id })}>
                {saving.pending ? "Save হচ্ছে…" : button}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => dropping.submit({ id: proposal.id })}>
                বাদ দিন
              </Button>
            </div>
          </>
        ) : (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            {status === "saved" ? (
              <>
                <Check aria-hidden className="size-5 text-primary" /> Save হয়েছে
              </>
            ) : (
              <>
                <X aria-hidden className="size-5" /> বাদ দেওয়া হয়েছে
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}
