"use server";

import { z } from "zod";
import { getAccounts, getAllTransactions, getCategories } from "@/features/money/queries";
import { type TransactionType, TYPE_NAMES } from "@/features/money/types";
import { requireAdmin } from "@/lib/auth/session";
import { isDate } from "@/lib/dates";

const filterInput = z.strictObject({
  from: z.string().refine(isDate),
  to: z.string().refine(isDate),
  /** Given: only expenses in these categories. Null in the list: expenses without a category. */
  categoryIds: z.array(z.uuid().nullable()).max(500).optional(),
});
export type EntryFilter = z.input<typeof filterInput>;
export type FoundEntry = { id: string; title: string; detail: string; type: TransactionType; amount_minor: number; occurred_on: string };

/** The entries behind one bar, slice or day of a chart. */
export async function findEntries(input: EntryFilter): Promise<FoundEntry[]> {
  await requireAdmin();
  const { from, to, categoryIds } = filterInput.parse(input);
  const [transactions, accounts, categories] = await Promise.all([
    getAllTransactions(from, to),
    getAccounts(),
    getCategories(),
  ]);
  const accountName = new Map(accounts.map((item) => [item.id, item.name]));
  const categoryName = new Map(categories.map((item) => [item.id, item.name]));
  return transactions
    .filter((t) => (categoryIds ? t.type === "expense" && categoryIds.includes(t.category_id) : t.transfer_id === null))
    .slice(0, 300)
    .map((t) => ({
      id: t.id,
      title: categoryName.get(t.category_id ?? "") ?? TYPE_NAMES[t.type],
      detail: [accountName.get(t.account_id), t.note].filter(Boolean).join(", "),
      type: t.type,
      amount_minor: t.amount_minor,
      occurred_on: t.occurred_on,
    }));
}
