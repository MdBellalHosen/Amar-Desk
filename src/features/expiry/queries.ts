import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Expiry } from "./types";

/** The nearest date first. */
export async function getExpiries(from = "0001-01-01", to = "9999-12-31"): Promise<Expiry[]> {
  const supabase = await createClient();
  return rows<Expiry>(
    supabase
      .from("expiries")
      .select("id,title,kind,expires_on,note")
      .gte("expires_on", from)
      .lte("expires_on", to)
      .order("expires_on")
      .order("created_at"),
  );
}
