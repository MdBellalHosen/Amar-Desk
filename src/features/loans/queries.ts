import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Loan, LoanPayment } from "./types";

/** Open ones first, by due date. What is paid and what is left is added up by the database. */
export const getLoans = cache(async (): Promise<Loan[]> => {
  const supabase = await createClient();
  const [loans, balances, payments] = await Promise.all([
    rows<Omit<Loan, "paid_minor" | "left_minor" | "payments">>(
      supabase
        .from("loans")
        .select("id,person,direction,amount_minor,started_on,due_on,note,transaction_id")
        .order("due_on", { nullsFirst: false })
        .order("started_on")
        .order("created_at"),
    ),
    rows<{ loan_id: string; paid_minor: number; left_minor: number }>(supabase.rpc("loan_balances")),
    rows<LoanPayment>(
      supabase
        .from("loan_payments")
        .select("id,loan_id,amount_minor,paid_on,transaction_id")
        .order("paid_on", { ascending: false })
        .order("created_at", { ascending: false }),
    ),
  ]);
  const balanceOf = new Map(balances.map(({ loan_id, ...balance }) => [loan_id, balance]));
  return loans
    .map((loan) => ({
      ...loan,
      ...(balanceOf.get(loan.id) ?? { paid_minor: 0, left_minor: loan.amount_minor }),
      payments: payments.filter((payment) => payment.loan_id === loan.id),
    }))
    .sort((a, b) => Number(a.left_minor === 0) - Number(b.left_minor === 0));
});
