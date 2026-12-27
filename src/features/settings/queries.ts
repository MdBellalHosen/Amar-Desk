import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export type Settings = { hide_balance: boolean; dashboard_order: string[] };

export const getSettings = cache(async (): Promise<Settings> => {
  const supabase = await createClient();
  const [settings] = await rows<Settings>(supabase.from("settings").select("hide_balance,dashboard_order"));
  return settings ?? { hide_balance: false, dashboard_order: [] };
});
