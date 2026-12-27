import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Bill } from "./types";

export const getBills = cache(async (): Promise<Bill[]> => {
  const supabase = await createClient();
  return rows<Bill>(
    supabase
      .from("bills")
      .select("id,name,amount_minor,cycle,next_due_on,account_id,category_id,remind_days,note")
      .order("next_due_on")
      .order("created_at"),
  );
});
