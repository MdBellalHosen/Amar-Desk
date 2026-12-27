import "server-only";
import { cache } from "react";
import { addDays, addMonths, monthStart, todayInDhaka } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Account, Category, MoneyChoices, Recurring, Transaction } from "./types";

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

export const getTransactions = (month: string) =>
  getAllTransactions(monthStart(month), addDays(monthStart(addMonths(month, 1)), -1));

const COLUMNS = "id,account_id,type,amount_minor,category_id,transfer_id,occurred_on,note,receipt_id";
const PAGE = 1000; // the most Supabase returns at once

/** Newest first, page by page. Without dates: everything there is. */
export async function getAllTransactions(from = "0001-01-01", to = "9999-12-31"): Promise<Transaction[]> {
  const supabase = await createClient();
  const all: Transaction[] = [];
  for (let start = 0; ; start += PAGE) {
    const page = await rows<Transaction>(
      supabase
        .from("transactions")
        .select(COLUMNS)
        .gte("occurred_on", from)
        .lte("occurred_on", to)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, start + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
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

export async function getRecurring(): Promise<Recurring[]> {
  const supabase = await createClient();
  return rows<Recurring>(
    supabase
      .from("recurring_entries")
      .select("id,type,account_id,category_id,amount_minor,note,repeat_rule,next_on")
      .order("next_on"),
  );
}

export const recurringIsDue = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const due = await rows(supabase.from("recurring_entries").select("id").lte("next_on", todayInDhaka()).limit(1));
  return due.length > 0;
});
