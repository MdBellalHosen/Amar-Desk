"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { amountInput, dayInput, noteInput, optionalDayInput, optionalIdInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

const finish = (error: PostgrestError | null): ActionResult => {
  if (error?.message.includes("already paid back")) return { error: "এর চেয়ে বেশি টাকা আগেই শোধ হয়ে গেছে।" };
  if (error?.message.includes("more than what is left")) return { error: "বাকি টাকার চেয়ে বেশি লেখা হয়েছে।" };
  return error ? { error: SAVE_FAILED } : saved();
};

const loanInput = z
  .strictObject({
    id: z.uuid().optional(),
    person: z.string().trim().min(1, "কার সঙ্গে লেনদেন, নাম দিন।").max(60, "নাম ৬০ অক্ষরের মধ্যে লিখুন।"),
    direction: z.enum(["lent", "borrowed"]),
    amount: amountInput,
    started_on: dayInput,
    due_on: optionalDayInput,
    note: noteInput(),
    account_id: optionalIdInput, // empty: this loan is older than the app, so no balance moves
  })
  .refine((loan) => !loan.due_on || loan.due_on >= loan.started_on, "ফেরতের তারিখ শুরুর তারিখের আগে হতে পারে না।");
export type LoanInput = z.input<typeof loanInput>;

export async function saveLoan(input: LoanInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = loanInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const loan = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_loan", {
    loan: loan.id ?? null,
    who: loan.person,
    way: loan.direction,
    amount: loan.amount,
    on_date: loan.started_on,
    due: loan.due_on,
    memo: loan.note,
    account: loan.account_id,
  });
  return finish(error);
}

const paymentInput = z.strictObject({ id: z.uuid(), amount: amountInput, paid_on: dayInput, account_id: optionalIdInput });

export async function payLoan(input: z.input<typeof paymentInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = paymentInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, amount, paid_on, account_id } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_loan", { loan: id, amount, on_date: paid_on, account: account_id });
  return finish(error);
}

export async function deleteLoanPayment(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_loan_payment", { payment: z.uuid().parse(input.id) });
  return finish(error);
}

export async function deleteLoan(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_loan", { loan: z.uuid().parse(input.id) });
  return finish(error);
}
