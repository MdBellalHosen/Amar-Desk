import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** All data from one moment, gzipped. The browser encrypts it before it becomes a file. */
export async function GET() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("export_data");
  if (error) return new Response("Database is not reachable", { status: 503 });
  const body = await promisify(gzip)(JSON.stringify(data));
  return new Response(new Uint8Array(body), {
    headers: { "content-type": "application/octet-stream", "cache-control": "private, no-store" },
  });
}
