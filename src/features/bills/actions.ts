"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { isDate } from "@/lib/dates";
import { parseTaka } from "@/lib/money";
import { type ActionResult, rows, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

function done(): ActionResult {
  revalidatePath("/", "layout");
  return {};
}

const amount = z.string().transform((text, context) => {
  const minor = parseTaka(text);
  if (minor) return minor;
  context.addIssue({ code: "custom", message: "টাকার পরিমাণ ঠিক করে লিখুন, যেমন 1200।" });
  return z.NEVER;
});
const day = z.string().refine(isDate, "তারিখ ঠিক করে দিন।");
const optionalId = z
  .string()
  .transform((text) => text || null)
  .pipe(z.uuid().nullable());

const billInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Bill-এর নাম দিন, যেমন Internet।").max(80, "নাম ৮০ অক্ষরের মধ্যে লিখুন।"),
  amount,
  cycle: z.enum(["weekly", "monthly", "yearly"]),
  next_due_on: day,
  account_id: optionalId,
  category_id: optionalId,
  remind_days: z.enum(["", "0", "1", "3", "7"]).transform((text) => (text === "" ? null : Number(text))),
  note: z
    .string()
    .trim()
    .max(500, "Note ৫০০ অক্ষরের মধ্যে লিখুন।")
    .transform((text) => text || null),
});
export type BillInput = z.input<typeof billInput>;

export async function saveBill(input: BillInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = billInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, amount: amount_minor, ...rest } = parsed.data;
  const bill = { ...rest, amount_minor };
  const supabase = await createClient();

  if (!id) {
    const { error } = await supabase.from("bills").insert({ ...bill, anchor: bill.next_due_on });
    return error ? { error: SAVE_FAILED } : done();
  }
  // A new date or cycle starts a new series. Otherwise "every 31st" keeps its 31st.
  const [old] = await rows<{ cycle: string; next_due_on: string }>(
    supabase.from("bills").select("cycle,next_due_on").eq("id", id),
  );
  if (!old) return { error: SAVE_FAILED };
  const moved = old.cycle !== bill.cycle || old.next_due_on !== bill.next_due_on;
  const { error } = await supabase
    .from("bills")
    .update({ ...bill, ...(moved ? { anchor: bill.next_due_on } : {}) })
    .eq("id", id);
  return error ? { error: SAVE_FAILED } : done();
}

export async function deleteBill(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("bills").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : done();
}

const payInput = z.strictObject({
  id: z.uuid(),
  due: day,
  account_id: z.uuid("কোন account থেকে দিলেন, বেছে নিন।"),
  amount,
  paid_on: day,
});

/** `due` says which date is being paid, so an old page cannot pay the next month by mistake. */
export async function payBill(input: z.input<typeof payInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = payInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, due, account_id, amount: paid, paid_on } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_bill", { bill: id, due, account: account_id, amount: paid, paid_on });
  if (error?.message.includes("already paid")) return { error: "এই bill আগেই দেওয়া হয়ে গেছে। Page refresh করুন।" };
  return error ? { error: SAVE_FAILED } : done();
}

export async function unpayBill(input: { id: string; due: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("unpay_bill", { bill: z.uuid().parse(input.id), due: day.parse(input.due) });
  return error ? { error: "ফেরানো গেল না। পরের payment আগে মুছতে হবে।" } : done();
}
