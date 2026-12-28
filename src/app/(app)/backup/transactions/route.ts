import { logActivity } from "@/features/activity/log";
import { getAccounts, getAllTransactions, getCategories } from "@/features/money/queries";
import type { TransactionType } from "@/features/money/types";
import { requireAdmin } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { todayInDhaka } from "@/lib/dates";
import { takaInput } from "@/lib/money";

const TYPES: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  adjustment_in: "Adjustment in",
  adjustment_out: "Adjustment out",
  loan_in: "Loan in",
  loan_out: "Loan out",
};

export async function GET() {
  await requireAdmin();
  const [transactions, accounts, categories] = await Promise.all([getAllTransactions(), getAccounts(), getCategories()]);
  const account = new Map(accounts.map((item) => [item.id, item.name]));
  const category = new Map(categories.map((item) => [item.id, item.name]));
  const csv = toCsv([
    ["Date", "Type", "Amount", "Category", "Account", "Note"],
    ...transactions.map((t) => [
      t.occurred_on,
      TYPES[t.type],
      takaInput(t.amount_minor),
      category.get(t.category_id ?? "") ?? "",
      account.get(t.account_id) ?? "",
      t.note,
    ]),
  ]);
  await logActivity("csv_exported");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="transactions-${todayInDhaka()}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
