"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { requireAdmin } from "@/lib/auth/session";
import { withoutDuplicates } from "@/lib/csv-import";
import { isDate } from "@/lib/dates";
import { parseTaka } from "@/lib/money";
import { type ActionResult, rows, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { getAccounts, getAllTransactions, getCategories } from "./queries";

const DEFAULT_CATEGORIES = {
  expense: ["খাবার", "যাতায়াত", "বাসা", "Bill", "কেনাকাটা", "পড়াশোনা", "চিকিৎসা", "বিনোদন", "অন্যান্য"],
  income: ["বেতন", "Freelance", "পরিবার", "অন্যান্য"],
};

const firstError = (error: z.ZodError) => ({ error: error.issues[0].message });

const amount = z.string().transform((text, context) => {
  const minor = parseTaka(text);
  if (minor) return minor;
  context.addIssue({ code: "custom", message: "টাকার পরিমাণ ঠিক করে লিখুন, যেমন 250 বা 250.50।" });
  return z.NEVER;
});
/** Can be zero or negative: a card can start with a debt. */
const signedAmount = z.string().transform((text, context) => {
  const negative = /^\s*[-−]/.test(text);
  const minor = text.trim() === "" ? 0 : parseTaka(text.replace(/^\s*[-−]/, ""));
  if (minor !== null) return negative ? -minor : minor;
  context.addIssue({ code: "custom", message: "টাকার পরিমাণ ঠিক করে লিখুন।" });
  return z.NEVER;
});
const day = z.string().refine(isDate, "তারিখ ঠিক করে দিন।");
const note = z
  .string()
  .trim()
  .max(500, "Note ৫০০ অক্ষরের মধ্যে লিখুন।")
  .transform((text) => text || null);
const optionalId = z
  .string()
  .transform((text) => text || null)
  .pipe(z.uuid().nullable());

function done(): ActionResult {
  revalidatePath("/", "layout");
  return {};
}

const accountInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Account-এর নাম দিন।").max(60),
  type: z.enum(["cash", "bkash", "nagad", "bank", "card"]),
  opening: signedAmount,
  last4: z
    .string()
    .trim()
    .regex(/^(\d{4})?$/, "শুধু শেষ ৪ সংখ্যা দিন, পুরো number নয়।")
    .transform((text) => text || null),
});

export async function saveAccount(input: z.input<typeof accountInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = accountInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const { id, opening, ...rest } = parsed.data;
  const row = { ...rest, opening_minor: opening };

  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("accounts").update(row).eq("id", id);
    return error ? { error: SAVE_FAILED } : done();
  }

  const { error } = await supabase.from("accounts").insert(row);
  if (error) return { error: SAVE_FAILED };
  const existing = await rows(supabase.from("categories").select("id").limit(1));
  if (existing.length === 0) {
    await supabase.from("categories").insert(
      Object.entries(DEFAULT_CATEGORIES).flatMap(([kind, names]) =>
        names.map((name, index) => ({ kind, name, sort_order: index })),
      ),
    );
  }
  return done();
}

export async function archiveAccount(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("accounts")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : done();
}

const adjustInput = z.strictObject({ id: z.uuid(), actual: signedAmount, occurred_on: day });

/** "I counted, and there is really this much." Saves the difference as an adjustment. */
export async function adjustBalance(input: z.input<typeof adjustInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = adjustInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const { id, actual, occurred_on } = parsed.data;

  const supabase = await createClient();
  const balances = await rows<{ account_id: string; balance_minor: number }>(supabase.rpc("account_balances"));
  const current = balances.find((row) => row.account_id === id);
  if (!current) return { error: SAVE_FAILED };
  const difference = actual - current.balance_minor;
  if (difference === 0) return done();

  const { error } = await supabase.from("transactions").insert({
    account_id: id,
    type: difference > 0 ? "adjustment_in" : "adjustment_out",
    amount_minor: Math.abs(difference),
    occurred_on,
  });
  return error ? { error: SAVE_FAILED } : done();
}

const entryInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.enum(["income", "expense"]),
    id: z.uuid().optional(),
    amount,
    account_id: z.uuid("Account বেছে নিন।"),
    category_id: optionalId,
    occurred_on: day,
    note,
    receipt_id: z.uuid().optional(), // left out: the receipt stays as it was
  }),
  z.strictObject({
    kind: z.literal("transfer"),
    transfer_id: z.uuid().optional(),
    amount,
    account_id: z.uuid("কোন account থেকে, বেছে নিন।"),
    to_account_id: z.uuid("কোন account-এ, বেছে নিন।"),
    occurred_on: day,
    note,
  }),
]);
export type EntryInput = z.input<typeof entryInput>;

export async function saveEntry(input: EntryInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = entryInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const entry = parsed.data;
  const supabase = await createClient();

  if (entry.kind === "transfer") {
    if (entry.account_id === entry.to_account_id) return { error: "দুটো আলাদা account বেছে নিন।" };
    const { error } = await supabase.rpc("save_transfer", {
      from_account: entry.account_id,
      to_account: entry.to_account_id,
      amount: entry.amount,
      on_date: entry.occurred_on,
      memo: entry.note,
      replaces: entry.transfer_id ?? null,
    });
    return error ? { error: SAVE_FAILED } : done();
  }

  const row = {
    type: entry.kind,
    amount_minor: entry.amount,
    account_id: entry.account_id,
    category_id: entry.category_id,
    occurred_on: entry.occurred_on,
    note: entry.note,
    ...(entry.receipt_id ? { receipt_id: entry.receipt_id } : {}),
  };
  const { error } = entry.id
    ? await supabase.from("transactions").update(row).eq("id", entry.id)
    : await supabase.from("transactions").insert(row);
  return error ? { error: SAVE_FAILED } : done();
}

/** Deleting one side of a transfer deletes the other side with it. */
export async function deleteEntry(input: { id: string; transfer_id: string | null }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const query = supabase.from("transactions").delete();
  const { error } = input.transfer_id
    ? await query.eq("transfer_id", z.uuid().parse(input.transfer_id))
    : await query.eq("id", z.uuid().parse(input.id));
  return error ? { error: "মোছা যায়নি। আবার চেষ্টা করুন।" } : done();
}

const categoryInput = z.strictObject({
  id: z.uuid().optional(),
  kind: z.enum(["income", "expense"]),
  name: z.string().trim().min(1, "Category-র নাম দিন।").max(40),
});

export async function saveCategory(input: z.input<typeof categoryInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = categoryInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const { id, kind, name } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("categories").update({ name }).eq("id", id)
    : await supabase.from("categories").insert({ kind, name });
  if (error?.code === "23505") return { error: "এই নামে একটা category আগে থেকেই আছে।" };
  return error ? { error: SAVE_FAILED } : done();
}

/** Old entries keep their category, so it is hidden from the add form, not deleted. */
export async function archiveCategory(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("categories")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : done();
}

const recurringInput = z.strictObject({
  kind: z.enum(["income", "expense"]),
  amount,
  account_id: z.uuid("Account বেছে নিন।"),
  category_id: optionalId,
  occurred_on: day,
  note,
  repeat_rule: z.enum(["daily", "weekly", "monthly", "yearly"]),
});
export type RecurringInput = z.input<typeof recurringInput>;

/** Saves the rule. The entries themselves, today's too, are written by post_recurring. */
export async function saveRecurring(input: RecurringInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = recurringInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const { kind, amount: amount_minor, occurred_on, ...rest } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("recurring_entries")
    .insert({ ...rest, type: kind, amount_minor, anchor: occurred_on, next_on: occurred_on });
  if (error) return { error: SAVE_FAILED };
  await supabase.rpc("post_recurring");
  return done();
}

export async function stopRecurring(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("recurring_entries").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : done();
}

/** Runs when the app opens and something is due. Returns how many entries were added. */
export async function postRecurring(): Promise<number> {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase.rpc("post_recurring");
  revalidatePath("/", "layout");
  return Number(data ?? 0);
}

const importInput = z.strictObject({
  account_id: z.uuid("কোন account-এ যাবে, বেছে নিন।"),
  entries: z
    .array(
      z.strictObject({
        type: z.enum(["income", "expense"]),
        amount_minor: z.int().positive().max(100_000_000_000_000),
        occurred_on: day,
        category: z.string().trim().max(40),
        account: z.string().trim(),
        note,
      }),
    )
    .min(1)
    .max(5000, "এক file-এ ৫০০০-এর বেশি entry নেওয়া যায় না। ভাগ করে দিন।"),
});

/** Accounts and categories are matched by name. A new category is made, a new account is not. */
export async function importEntries(
  input: z.input<typeof importInput>,
): Promise<{ added: number; already: number } | { error: string }> {
  await requireAdmin();
  const parsed = importInput.safeParse(input);
  if (!parsed.success) return firstError(parsed.error);
  const { account_id, entries } = parsed.data;
  const supabase = await createClient();

  const same = (text: string) => text.normalize("NFKC").trim().toLowerCase();
  const accounts = new Map((await getAccounts()).map((account) => [same(account.name), account.id]));
  const keyOf = (kind: string, name: string) => `${kind}/${same(name)}`;
  const known = new Set((await getCategories()).map((category) => keyOf(category.kind, category.name)));
  const missing = new Map(
    entries
      .filter((entry) => entry.category && !known.has(keyOf(entry.type, entry.category)))
      .map((entry) => [keyOf(entry.type, entry.category), { kind: entry.type, name: entry.category }]),
  );
  if (missing.size > 0) {
    const { error } = await supabase.from("categories").insert([...missing.values()]);
    if (error) return { error: SAVE_FAILED };
  }
  const categories = new Map(
    (await rows<{ id: string; kind: string; name: string }>(supabase.from("categories").select("id,kind,name"))).map(
      (category) => [keyOf(category.kind, category.name), category.id],
    ),
  );

  const dates = entries.map((entry) => entry.occurred_on).sort();
  const incoming = entries.map((entry) => ({
    type: entry.type,
    amount_minor: entry.amount_minor,
    occurred_on: entry.occurred_on,
    note: entry.note ?? "",
    account_id: accounts.get(same(entry.account)) ?? account_id,
    category_id: categories.get(keyOf(entry.type, entry.category)) ?? null,
  }));
  const fresh = withoutDuplicates(incoming, await getAllTransactions(dates[0], dates.at(-1)));
  if (fresh.length > 0) {
    // One request, so either every entry is added or none is.
    const { error } = await supabase
      .from("transactions")
      .insert(fresh.map((entry) => ({ ...entry, note: entry.note || null })));
    if (error) return { error: SAVE_FAILED };
    await logActivity("csv_imported", String(fresh.length));
  }
  revalidatePath("/", "layout");
  return { added: fresh.length, already: incoming.length - fresh.length };
}
