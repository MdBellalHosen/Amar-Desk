import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export async function countDevices(): Promise<number> {
  const supabase = await createClient();
  return (await rows(supabase.from("push_subscriptions").select("id"))).length;
}
