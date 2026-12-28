import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, OWNER, runAs, STRANGER, type Caller } from "../support/db.mts";

const ownerWith2fa: Caller = { role: "authenticated", sub: OWNER.id, aal: "aal2" };

const blocked: [string, Caller][] = [
  ["Admin, 2FA ছাড়া (aal1)", { role: "authenticated", sub: OWNER.id, aal: "aal1" }],
  ["Admin, aal claim ছাড়া", { role: "authenticated", sub: OWNER.id }],
  ["অন্য user, 2FA সহ", { role: "authenticated", sub: STRANGER.id, aal: "aal2" }],
  ["login ছাড়া কেউ", { role: "anon" }],
];

const wrappedKey = (type: string) => ({
  salt: "A".repeat(24),
  kdf_params: { kdf: type },
  wrapped_key: "B".repeat(64),
  iv: "C".repeat(16),
});

// One row in every public table. A new table must be added here, or the first test fails.
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const seed: Record<string, string> = {
  accounts: `insert into public.accounts (id, user_id, name, type) values ('${id(1)}', '${OWNER.id}', 'Cash', 'cash')`,
  categories: `insert into public.categories (user_id, name, kind) values ('${OWNER.id}', 'Food', 'expense')`,
  transactions: `insert into public.transactions (user_id, account_id, type, amount_minor, occurred_on)
    values ('${OWNER.id}', '${id(1)}', 'expense', 5000, '2026-12-28')`,
  attendance_places: `insert into public.attendance_places (id, user_id, name) values ('${id(2)}', '${OWNER.id}', 'CSE400')`,
  attendance_records: `insert into public.attendance_records (user_id, place_id, date, status)
    values ('${OWNER.id}', '${id(2)}', '2026-12-28', 'present')`,
  tasks: `insert into public.tasks (user_id, title) values ('${OWNER.id}', 'secret task')`,
  notes: `insert into public.notes (user_id, title) values ('${OWNER.id}', 'x')`,
  activity_log: `insert into public.activity_log (user_id, action) values ('${OWNER.id}', 'login')`,
  recurring_entries: `insert into public.recurring_entries (user_id, type, account_id, amount_minor, repeat_rule, anchor, next_on)
    values ('${OWNER.id}', 'expense', '${id(1)}', 100, 'monthly', '2099-01-01', '2099-01-01')`,
  bills: `insert into public.bills (user_id, name, amount_minor, cycle, anchor, next_due_on)
    values ('${OWNER.id}', 'x', 100, 'monthly', '2099-01-01', '2099-01-01')`,
  budgets: `insert into public.budgets (user_id, category_id, month, limit_minor)
    select user_id, id, '2026-12-01', 100 from public.categories`,
  loans: `insert into public.loans (id, user_id, person, direction, amount_minor, started_on)
    values ('${id(8)}', '${OWNER.id}', 'x', 'lent', 100, '2026-12-28')`,
  loan_payments: `insert into public.loan_payments (user_id, loan_id, amount_minor, paid_on)
    values ('${OWNER.id}', '${id(8)}', 100, '2026-12-28')`,
  projects: `insert into public.projects (user_id, name) values ('${OWNER.id}', 'x')`,
  expiries: `insert into public.expiries (user_id, title, kind, expires_on) values ('${OWNER.id}', 'x', 'domain', '2099-01-01')`,
  goals: `insert into public.goals (user_id, title, kind, target) values ('${OWNER.id}', 'x', 'money', 100)`,
  habits: `insert into public.habits (id, user_id, name, frequency) values ('${id(9)}', '${OWNER.id}', 'x', 'daily')`,
  habit_logs: `insert into public.habit_logs (user_id, habit_id, date) values ('${OWNER.id}', '${id(9)}', '2026-12-28')`,
  journal_entries: `insert into public.journal_entries (id, user_id, entry_date, ciphertext, iv)
    values ('${id(5)}', '${OWNER.id}', '2026-12-28', '${"A".repeat(24)}', '${"C".repeat(16)}')`,
  contacts: `insert into public.contacts (user_id, name) values ('${OWNER.id}', 'x')`,
  bookmarks: `insert into public.bookmarks (user_id, url, title) values ('${OWNER.id}', 'https://example.com', 'x')`,
  courses: `insert into public.courses (id, user_id, title) values ('${id(0)}', '${OWNER.id}', 'x')`,
  study_logs: `insert into public.study_logs (user_id, course_id, studied_on, minutes)
    values ('${OWNER.id}', '${id(0)}', '2026-12-28', 30)`,
  reminders: `insert into public.reminders (user_id, source_type, remind_at) values ('${OWNER.id}', 'daily', now())`,
  push_subscriptions: `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values ('${OWNER.id}', 'https://web.push.apple.com/x', '${"A".repeat(87)}', '${"A".repeat(22)}')`,
  push_setup: `insert into public.push_setup (user_id, public_key, private_key, site_url)
    values ('${OWNER.id}', '${"A".repeat(87)}', '${"A".repeat(43)}', 'https://x.example')`,
  chat_threads: `insert into public.chat_threads (id, user_id, title) values ('${id(6)}', '${OWNER.id}', 'x')`,
  chat_messages: `insert into public.chat_messages (id, user_id, thread_id, role, content)
    values ('${id(7)}', '${OWNER.id}', '${id(6)}', 'user', 'x')`,
  chat_proposals: `insert into public.chat_proposals (user_id, message_id, kind, payload)
    values ('${OWNER.id}', '${id(7)}', 'task', '{}')`,
  ai_usage: `insert into public.ai_usage (user_id, model) values ('${OWNER.id}', 'x')`,
  vault_items: `insert into public.vault_items (id, user_id, ciphertext, iv)
    values ('${id(3)}', '${OWNER.id}', '${"A".repeat(24)}', '${"C".repeat(16)}')`,
  documents: `insert into public.documents (id, user_id, storage_path, mode, category, size, title, mime_type)
    values ('${id(4)}', '${OWNER.id}', '${OWNER.id}/${id(4)}', 'normal', 'other', 10, 'x', 'application/pdf')`,
  settings: `insert into public.settings (user_id) values ('${OWNER.id}')`,
  vault_keys: `insert into public.vault_keys (user_id, type, salt, kdf_params, wrapped_key, iv)
    values ('${OWNER.id}', 'passkey', '${"A".repeat(24)}', '{}', '${"B".repeat(64)}', '${"C".repeat(16)}')`,
};

describe("PRD section 10: 2FA ছাড়া কোনো table বা file পড়া যায় না", () => {
  let db: PGlite;
  let tables: string[];

  beforeAll(async () => {
    db = await createTestDb();
    tables = (
      await db.query<{ name: string }>(
        "select tablename as name from pg_tables where schemaname = 'public' order by 1",
      )
    ).rows.map((row) => row.name);
    for (const sql of Object.values(seed)) await db.exec(sql);
    await db.query("insert into storage.objects (bucket_id, name) values ('documents', $1)", [
      `${OWNER.id}/nid.pdf`,
    ]);
  });

  it("প্রতিটি public table এই test-এ আছে", () => {
    expect(tables).toEqual(Object.keys(seed).sort());
  });

  it("প্রতিটি public table-এ RLS চালু", async () => {
    const { rows } = await db.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("কোনো view বা function RLS এড়িয়ে যায় না, আর login ছাড়া শুধু cron-এর দুটো function ডাকা যায়", async () => {
    const { rows } = await db.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and (p.prosecdef or has_function_privilege('anon', p.oid, 'execute'))
       union all
       select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('v', 'm') order by 1`,
    );
    expect(rows.map((row) => (row as { proname: string }).proname)).toEqual(["finish_push", "start_push"]);
  });

  it("Cron-এর function ঠিক secret ছাড়া কিছুই দেয় না, কিছুই মোছে না, আর secret কেউ পড়তে পারে না", async () => {
    const anyone: Caller = { role: "anon" };
    const [{ secret }] = (await db.query<{ secret: string }>("select secret from private.cron_secret")).rows;
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    const start = (token: string | null) =>
      runAs(db, anyone, async (tx) => (await tx.query<{ job: object | null }>("select public.start_push($1, false) as job", [token])).rows[0].job);
    for (const wrong of [null, "", "0".repeat(64), secret.slice(1)]) expect(await start(wrong)).toBeNull();
    const devices = () => db.query("select id from public.push_subscriptions");
    const ids = (await devices()).rows.map((row) => (row as { id: string }).id);
    await runAs(db, anyone, (tx) => tx.query("select public.finish_push($1, $2, $2)", ["0".repeat(64), ids]));
    expect((await devices()).rows).toHaveLength(1);
    expect(await start(secret)).toMatchObject({ keys: { site_url: "https://x.example" }, devices: [{ id: ids[0] }] });
    for (const [, caller] of [["Admin", ownerWith2fa] as const, ...blocked]) {
      await expect(runAs(db, caller, (tx) => tx.query("select * from private.cron_secret"))).rejects.toThrow(/permission denied/);
    }
    await expect(runAs(db, ownerWith2fa, (tx) => tx.query("select public.start_push('x', true)"))).rejects.toThrow(/permission denied/);
  });

  it("Admin 2FA সহ সব table ও file পড়তে পারে", async () => {
    for (const table of tables) {
      const { rows } = await runAs(db, ownerWith2fa, (tx) => tx.query(`select * from public.${table}`));
      expect(rows, table).toHaveLength(1);
    }
    const files = await runAs(db, ownerWith2fa, (tx) => tx.query("select * from storage.objects"));
    expect(files.rows).toHaveLength(1);
  });

  describe.each(blocked)("%s", (_label, caller) => {
    it("কোনো table পড়তে, বদলাতে বা মুছতে পারে না", async () => {
      for (const table of tables) {
        for (const sql of [
          `select * from public.${table}`,
          `update public.${table} set user_id = user_id returning *`,
          `delete from public.${table} returning *`,
        ]) {
          const seen = await runAs(db, caller, (tx) => tx.query(sql)).then(
            (result) => result.rows,
            (error) => {
              expect(String(error)).toMatch(/permission denied/);
              return [];
            },
          );
          expect(seen, sql).toEqual([]);
        }
      }
    });

    it("নতুন row লিখতে পারে না", async () => {
      await expect(
        runAs(db, caller, (tx) =>
          tx.query("insert into public.tasks (user_id, title) values ($1, 'x')", [caller.sub ?? OWNER.id]),
        ),
      ).rejects.toThrow(/row-level security|permission denied/);
    });

    it("কোনো file দেখতে বা রাখতে পারে না", async () => {
      const files = await runAs(db, caller, (tx) => tx.query("select * from storage.objects"));
      expect(files.rows).toEqual([]);
      await expect(
        runAs(db, caller, (tx) =>
          tx.query("insert into storage.objects (bucket_id, name) values ('documents', $1)", [
            `${caller.sub ?? OWNER.id}/x.pdf`,
          ]),
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("backup নামাতে, restore করতে বা search করতে পারে না", async () => {
      const attempt = (sql: string) =>
        runAs(db, caller, (tx) => tx.query<{ out: unknown }>(sql)).then(
          (result) => JSON.stringify(result.rows),
          (error) => {
            expect(String(error)).toMatch(/permission denied|not allowed/);
            return "";
          },
        );
      expect(await attempt("select public.export_data() as out")).not.toContain("secret task");
      expect(await attempt("select * from public.search_all('secret')")).not.toContain("secret task");
      expect(await attempt("select public.restore_data('{}', '{}', '{}') as out")).toBe("");
    });

    it("setup শেষ করতে পারে না", async () => {
      await expect(
        runAs(db, caller, (tx) =>
          tx.query("select public.finish_onboarding($1, $2)", [wrappedKey("m"), wrappedKey("r")]),
        ),
      ).rejects.toThrow(/not allowed|permission denied/);
    });
  });

  it("Activity Log Admin নিজেও বদলাতে বা মুছতে পারে না", async () => {
    for (const sql of ["update public.activity_log set action = 'other'", "delete from public.activity_log"]) {
      await expect(runAs(db, ownerWith2fa, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
    }
  });

  it("Reminder-এর function শুধু cron route চালাতে পারে, Admin-এর session-ও না", async () => {
    for (const call of ["claim_reminders()", "release_reminders('{}')", "claim_daily()"]) {
      for (const [, caller] of [["Admin", ownerWith2fa] as const, ...blocked]) {
        await expect(runAs(db, caller, (tx) => tx.query(`select * from public.${call}`))).rejects.toThrow(/permission denied/);
      }
    }
    await expect(runAs(db, ownerWith2fa, (tx) => tx.query("delete from public.reminders"))).rejects.toThrow(/permission denied/);
  });

  it("AI-এর জন্য Vault বা Journal চালু করাই যায় না", async () => {
    const allow = (scope: string) => runAs(db, ownerWith2fa, (tx) => tx.query("update public.settings set ai_scopes = $1", [[scope]]));
    await allow("money");
    for (const scope of ["vault", "journal", "locked"]) await expect(allow(scope)).rejects.toThrow(/settings_ai_scopes_known/);
  });

  it("Admin অন্য কারও নামে row লিখতে পারে না", async () => {
    await expect(
      runAs(db, ownerWith2fa, (tx) =>
        tx.query("insert into public.tasks (user_id, title) values ($1, 'x')", [STRANGER.id]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("app_owner table API থেকে পড়া যায় না, আর দ্বিতীয় Admin বসানো যায় না", async () => {
    await expect(
      runAs(db, ownerWith2fa, (tx) => tx.query("select * from private.app_owner")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.query("insert into private.app_owner (user_id) values ($1)", [STRANGER.id]),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("Locked document (PRD section 7)", () => {
  const locked = { file_iv: "C".repeat(16), meta_ciphertext: "A".repeat(24), meta_iv: "C".repeat(16) };
  const add = (db: PGlite, columns: Record<string, unknown>) => {
    const row = { id: id(5), storage_path: `${OWNER.id}/${id(5)}`, category: "nid", size: 10, ...columns };
    const names = Object.keys(row);
    return runAs(db, ownerWith2fa, (tx) =>
      tx.query(
        `insert into public.documents (${names}) values (${names.map((_, i) => `$${i + 1}`)})`,
        Object.values(row),
      ),
    );
  };

  it("আসল নাম, ধরন বা tag plain text-এ রাখা যায় না", async () => {
    const db = await createTestDb();
    for (const leak of [{ title: "আমার NID" }, { mime_type: "application/pdf" }, { tags: ["nid"] }]) {
      await expect(add(db, { mode: "locked", ...locked, ...leak })).rejects.toThrow(/check constraint/);
    }
    await expect(add(db, { mode: "locked", ...locked, file_iv: null })).rejects.toThrow(/check constraint/);
    await add(db, { mode: "locked", ...locked });
  });

  it("২০ MB-র বেশি, বা অন্যের folder-এর path নেয় না", async () => {
    const db = await createTestDb();
    const normal = { mode: "normal", title: "x", mime_type: "application/pdf" };
    await expect(add(db, { ...normal, size: 20 * 1024 * 1024 + 1 })).rejects.toThrow(/check constraint/);
    await expect(add(db, { ...normal, storage_path: `${STRANGER.id}/${id(5)}` })).rejects.toThrow(/check constraint/);
  });
});

describe("finish_onboarding", () => {
  const finish = (db: PGlite) =>
    runAs(db, ownerWith2fa, (tx) =>
      tx.query("select public.finish_onboarding($1, $2)", [wrappedKey("m"), wrappedKey("r")]),
    );
  const status = async (db: PGlite) =>
    (await runAs(db, ownerWith2fa, (tx) => tx.query("select * from public.session_status()"))).rows[0];

  it("password বদলের পরেই শেষ হয়, আর পুরনো vault key কখনো বদলায় না", async () => {
    const db = await createTestDb();
    expect(await status(db)).toEqual({ is_owner: true, password_changed: false, onboarding_done: false });
    await expect(finish(db)).rejects.toThrow(/password step/);

    await runAs(db, ownerWith2fa, (tx) =>
      tx.query("insert into public.settings (password_changed_at) values (now())"),
    );
    await finish(db);
    expect(await status(db)).toEqual({ is_owner: true, password_changed: true, onboarding_done: true });
    await expect(finish(db)).rejects.toThrow(/already finished/);

    // Even if the flag is reset by hand, the existing keys stay.
    await db.exec("update public.settings set onboarding_done = false");
    await expect(finish(db)).rejects.toThrow(/already finished/);
    const { rows } = await db.query("select type from public.vault_keys order by type");
    expect(rows).toEqual([{ type: "master" }, { type: "recovery" }]);
  });

  it("একটা key ভুল হলে কিছুই save হয় না", async () => {
    const db = await createTestDb();
    await db.query("insert into public.settings (user_id, password_changed_at) values ($1, now())", [OWNER.id]);
    await expect(
      runAs(db, ownerWith2fa, (tx) =>
        tx.query("select public.finish_onboarding($1, $2)", [
          wrappedKey("m"),
          { ...wrappedKey("r"), wrapped_key: "short" },
        ]),
      ),
    ).rejects.toThrow(/check constraint/);
    expect((await db.query("select 1 from public.vault_keys")).rows).toEqual([]);
    expect(await status(db)).toMatchObject({ onboarding_done: false });
  });
});
