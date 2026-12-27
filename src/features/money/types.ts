export const ACCOUNT_TYPES = { cash: "Cash", bkash: "bKash", nagad: "Nagad", bank: "Bank", card: "Card" } as const;
export type AccountType = keyof typeof ACCOUNT_TYPES;

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  opening_minor: number;
  last4: string | null;
  archived_at: string | null;
  balance_minor: number;
};

export type Category = {
  id: string;
  name: string;
  kind: "income" | "expense";
  archived_at: string | null;
};

export type TransactionType =
  | "income"
  | "expense"
  | "transfer_in"
  | "transfer_out"
  | "adjustment_in"
  | "adjustment_out";

export type Transaction = {
  id: string;
  account_id: string;
  type: TransactionType;
  amount_minor: number;
  category_id: string | null;
  transfer_id: string | null;
  occurred_on: string;
  note: string | null;
  receipt_id: string | null;
};

export type MoneyChoices = { accounts: Account[]; categories: Category[]; lastAccountId: string | null };

export type Recurring = {
  id: string;
  type: "income" | "expense";
  account_id: string;
  category_id: string | null;
  amount_minor: number;
  note: string | null;
  repeat_rule: "daily" | "weekly" | "monthly" | "yearly";
  next_on: string;
};
