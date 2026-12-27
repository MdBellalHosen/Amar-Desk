import "server-only";
import { cache } from "react";
import { addMonths, monthStart } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Account, Category, MoneyChoices, Transaction } from "./types";

export const getAccounts = cache(async (): Promise<Account[]> => {
  const supabase = await createClient();
  const [accounts, balances] = await Promise.all([
    rows<Omit<Account, "balance_minor">>(
      supabase.from("accounts").select("id,name,type,opening_minor,last4,archived_at").order("created_at"),
    ),
    rows<{ account_id: string; balance_minor: number }>(supabase.rpc("account_balances")),
  ]);
  const balanceOf = new Map(balances.map((row) => [row.account_id, row.balance_minor]));
  return accounts.map((account) => ({ ...account, balance_minor: balanceOf.get(account.id) ?? 0 }));
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  return rows<Category>(
    supabase.from("categories").select("id,name,kind,archived_at").order("sort_order").order("created_at"),
  );
});

export async function getTransactions(month: string): Promise<Transaction[]> {
  const supabase = await createClient();
  return rows<Transaction>(
    supabase
      .from("transactions")
      .select("id,account_id,type,amount_minor,category_id,transfer_id,occurred_on,note,receipt_id")
      .gte("occurred_on", monthStart(month))
      .lt("occurred_on", monthStart(addMonths(month, 1)))
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }),
  );
}

export async function getMonthTotals(month: string) {
  const supabase = await createClient();
  const [totals] = await rows<{ income_minor: number; expense_minor: number }>(
    supabase.rpc("month_totals", { month_start: monthStart(month) }),
  );
  return totals;
}

/** What the add form needs. The account used last comes first in line. */
export const getMoneyChoices = cache(async (): Promise<MoneyChoices> => {
  const supabase = await createClient();
  const [accounts, categories, last] = await Promise.all([
    getAccounts(),
    getCategories(),
    rows<{ account_id: string }>(
      supabase
        .from("transactions")
        .select("account_id")
        .in("type", ["income", "expense"])
        .order("created_at", { ascending: false })
        .limit(1),
    ),
  ]);
  return {
    accounts: accounts.filter((account) => !account.archived_at),
    categories: categories.filter((category) => !category.archived_at),
    lastAccountId: last[0]?.account_id ?? null,
  };
});
