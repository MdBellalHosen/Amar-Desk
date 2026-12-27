import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const root = new URL("../../", import.meta.url);

export const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com" };
export const STRANGER = { id: "22222222-2222-4222-8222-222222222222", email: "stranger@example.com" };

let snapshot: Promise<Blob> | undefined;

/** A real Postgres (in WebAssembly) with every migration in supabase/migrations applied. */
export async function createTestDb() {
  snapshot ??= migrate().then((db) => db.dumpDataDir("none"));
  return new PGlite({ loadDataDir: await snapshot });
}

async function migrate() {
  const db = new PGlite();
  await db.exec(await readFile(new URL("tests/support/supabase-shim.sql", root), "utf8"));

  const folder = new URL("supabase/migrations/", root);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, folder), "utf8"));
  }

  for (const user of [OWNER, STRANGER]) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [user.id, user.email]);
  }
  await db.query("insert into private.app_owner (user_id) values ($1)", [OWNER.id]);
  return db;
}

export type Caller = { role: "anon" | "authenticated" | "service_role"; sub?: string; aal?: "aal1" | "aal2" };

/** Runs SQL the way the Supabase API does: as an API role, with the caller's JWT claims. */
export function runAs<T>(db: PGlite, caller: Caller, work: (tx: Transaction) => Promise<T>) {
  const { role, ...claims } = caller;
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role, ...claims }),
    ]);
    await tx.exec(`set local role ${role}`);
    return work(tx);
  });
}
