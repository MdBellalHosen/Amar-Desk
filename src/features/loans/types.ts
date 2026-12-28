import { dueText } from "@/features/bills/types";

/** lent: this person owes the Admin. borrowed: the Admin owes this person. */
export type Direction = "lent" | "borrowed";

export type Loan = {
  id: string;
  person: string;
  direction: Direction;
  amount_minor: number;
  started_on: string;
  due_on: string | null;
  note: string | null;
  transaction_id: string | null;
  paid_minor: number;
  left_minor: number;
  payments: LoanPayment[];
};
export type LoanPayment = { id: string; loan_id: string; amount_minor: number; paid_on: string; transaction_id: string | null };

export const LOAN_SIDE: Record<Direction, string> = { lent: "আমি পাব", borrowed: "আমি দেব" };

/** For the list, the calendar and the notification. */
export const loanDueText = (due: string, today: string) => (due < today ? `তারিখ ${dueText(due, today)}` : dueText(due, today));
