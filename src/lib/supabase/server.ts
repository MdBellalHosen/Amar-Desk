import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "@/lib/env";
import { hardened } from "./cookie-options";

/** Works as the signed-in Admin, so every query goes through Row Level Security. */
export async function createClient() {
  const env = supabaseEnv();
  if (!env) throw new Error("Supabase environment variables are missing");
  const store = await cookies();

  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, hardened(options));
        } catch {
          // Pages cannot set cookies while rendering. src/proxy.ts has already refreshed the session.
        }
      },
    },
  });
}
