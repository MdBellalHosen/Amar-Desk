import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

type Range = { from: string; to: string };

/** All sums come from the database. Nothing here adds up money. */
export async function getMoneyAnalytics(period: Range, months: Range) {
  const supabase = await createClient();
  const [balance, byMonth, spending] = await Promise.all([
    rows<{ day: string; balance_minor: number }>(
      supabase.rpc("daily_balance", { from_date: period.from, to_date: period.to }),
    ),
    rows<{ month: string; income_minor: number; expense_minor: number }>(
      supabase.rpc("money_by_month", { from_date: months.from, to_date: months.to }),
    ),
    rows<{ category_id: string | null; amount_minor: number }>(
      supabase.rpc("spending_by_category", { from_date: period.from, to_date: period.to }),
    ),
  ]);
  return { balance, byMonth, spending };
}

export async function getAttendanceByMonth(place: string, months: Range) {
  const supabase = await createClient();
  return rows<{ month: string; attended: number; total: number }>(
    supabase.rpc("attendance_by_month", { place, from_date: months.from, to_date: months.to }),
  );
}
