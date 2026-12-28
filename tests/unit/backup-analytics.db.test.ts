import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, OWNER, runAs, type Caller } from "../support/db.mts";

const admin: Caller = { role: "authenticated", sub: OWNER.id, aal: "aal2" };
let db: PGlite;
const on = (target: PGlite) => <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  runAs(target, admin, async (tx) => (await tx.query<T>(sql, params)).rows);
let run: ReturnType<typeof on>;

const wrapped = (letter: string) => ({
  salt: letter.repeat(24),
  kdf_params: { kdf: letter },
  wrapped_key: letter.repeat(64),
  iv: letter.repeat(16),
});
const finishSetup = async (target: PGlite, letter: string) => {
  const q = on(target);
  await q("insert into public.settings (password_changed_at) values (now())");
  await q("select public.finish_onboarding($1, $2)", [wrapped(letter), wrapped(letter)]);
};

beforeEach(async () => {
  db = await createTestDb();
  run = on(db);
  await finishSetup(db, "A");
});

const newId = async (sql: string, params: unknown[] = []) => (await run<{ id: string }>(`${sql} returning id`, params))[0].id;

async function fill() {
  const cash = await newId("insert into public.accounts (name, type, opening_minor) values ('Cash', 'cash', 100000)");
  const bkash = await newId("insert into public.accounts (name, type) values ('bKash', 'bkash')");
  const food = await newId("insert into public.categories (name, kind) values ('খাবার', 'expense')");
  const file = "33333333-3333-4333-8333-333333333333";
  await run(
    `insert into public.documents (id, storage_path, mode, category, size, title, mime_type, tags, uploaded_at)
     values ($1, $2, 'normal', 'receipt', 10, 'দোকানের memo', 'image/jpeg', '{বাজার}', now())`,
    [file, `${OWNER.id}/${file}`],
  );
  await run(
    `insert into public.transactions (account_id, type, amount_minor, category_id, occurred_on, note, receipt_id)
     values ($1, 'expense', 25050, $2, '2026-12-10', 'দুপুরের খাবার', $3)`,
    [cash, food, file],
  );
  await run("select public.save_transfer($1, $2, 30000, '2026-12-11')", [cash, bkash]);
  const place = await newId("insert into public.attendance_places (name) values ('CSE400')");
  await run("insert into public.attendance_records (place_id, date, status) values ($1, '2026-12-01', 'present')", [place]);
  const task = await newId("insert into public.tasks (title, due_on, repeat_rule) values ('Bill', '2099-01-31', 'monthly')");
  await run("select public.complete_task($1)", [task]);
  await run("insert into public.notes (title, body, tags) values ('Capstone', '- [ ] proposal লেখা', '{EWU}')");
  await run("insert into public.vault_items (id, ciphertext, iv) values (gen_random_uuid(), $1, $2)", ["B".repeat(24), "C".repeat(16)]);
  await run("insert into public.budgets (category_id, month, limit_minor) values ($1, '2026-12-01', 500000)", [food]);
  await run("select public.save_loan(null, 'Rahim', 'lent', 50000, '2026-12-20', '2027-01-01', null, $1)", [cash]);
  await run("select public.pay_loan(id, 20000, '2026-12-25', $1) from public.loans", [cash]);
  const project = await newId("insert into public.projects (name, live_url) values ('Amar Desk', 'https://example.com')");
  await run("insert into public.tasks (title, project_id, started_at) values ('Board', $1, now())", [project]);
  await run("insert into public.expiries (title, kind, expires_on) values ('ollyex.com', 'domain', '2027-05-01')");
  await run("insert into public.goals (title, kind, target, current, due_on) values ('Laptop', 'money', 8000000, 1500000, '2027-06-30')");
  const habit = await newId("insert into public.habits (name, frequency) values ('হাঁটা', 'daily')");
  await run("insert into public.habit_logs (habit_id, date) values ($1, '2026-12-01')", [habit]);
  await run("insert into public.journal_entries (id, entry_date, ciphertext, iv) values (gen_random_uuid(), '2026-12-01', $1, $2)", ["J".repeat(24), "C".repeat(16)]);
  await run("insert into public.contacts (name, phone, birth_month, birth_day) values ('Karim', '01700000000', 2, 29)");
  await run("insert into public.bookmarks (url, title, tags) values ('https://example.com/a', 'একটা লেখা', '{postgres}')");
  const course = await newId("insert into public.courses (title, lessons_total) values ('Statistics', 20)");
  await run("select public.log_study($1, 45, 2, '2026-12-01')", [course]);
  return { cash, bkash, food, place, file };
}

describe("Backup ও restore (M23)", () => {
  const counts = async (q: ReturnType<typeof on>) =>
    (await q<{ c: Record<string, number> }>("select public.data_counts() as c"))[0].c;
  const exported = async (q: ReturnType<typeof on>) =>
    (await q<{ data: Record<string, Record<string, unknown>[]> }>("select public.export_data() as data"))[0].data;

  it("খালি database-এ সব ফেরে, balance আর repeat সহ", async () => {
    const { food, bkash } = await fill();
    const bill = await newId(
      "insert into public.bills (name, amount_minor, cycle, anchor, next_due_on, category_id) values ('Internet', 120000, 'monthly', '2026-12-05', '2026-12-05', $1)",
      [food],
    );
    await run("select public.pay_bill($1, '2026-12-05', $2, 120000, '2026-12-05')", [bill, bkash]);
    const data = await exported(run);
    expect(JSON.stringify(data)).not.toContain(OWNER.id); // the backup is not tied to this account

    const fresh = await createTestDb();
    const there = on(fresh);
    await finishSetup(fresh, "Z");
    await there("insert into public.vault_keys (type, salt, kdf_params, wrapped_key, iv) values ('passkey', $1, '{}', $2, $3)", [
      "P".repeat(24),
      "P".repeat(64),
      "P".repeat(16),
    ]);
    await there("select public.restore_data($1, $2, $3)", [data, wrapped("A"), wrapped("A")]);

    expect(await counts(there)).toEqual({ ...(await counts(run)), documents: 0 }); // the files are still to come
    const balance = "select sum(balance_minor)::int as total from public.account_balances()";
    expect(await there(balance)).toEqual(await run(balance));
    // The passkey of the vault that was here before is gone: it opens nothing now.
    expect(await there("select distinct salt from public.vault_keys")).toEqual([{ salt: "A".repeat(24) }]);
    expect(await there("select storage_path, uploaded_at from public.documents")).toEqual([
      { storage_path: `${OWNER.id}/33333333-3333-4333-8333-333333333333`, uploaded_at: null },
    ]);

    await there("update public.documents set uploaded_at = now()");
    const strip = (rows: Record<string, unknown>[]) =>
      rows
        .map((row): Record<string, unknown> => ({ ...row, uploaded_at: null, updated_at: null }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const again = await exported(there);
    for (const [table, rows] of Object.entries(data)) {
      if (Array.isArray(rows)) expect(strip(again[table]), table).toEqual(strip(rows));
    }
  });

  it("যেখানে আগে থেকে data আছে সেখানে কিছুতেই লেখে না", async () => {
    await fill();
    const data = await exported(run);
    const before = await counts(run);
    await expect(run("select public.restore_data($1, $2, $2)", [data, wrapped("Q")])).rejects.toThrow(/not empty/);
    expect(await counts(run)).toEqual(before);
    expect(await run("select distinct salt from public.vault_keys")).toEqual([{ salt: "A".repeat(24) }]);
  });

  it("মাঝখানে একটা row নষ্ট হলে কিছুই লেখা হয় না", async () => {
    await fill();
    const data = await exported(run);
    data.notes[0].title = "x".repeat(300);
    const fresh = await createTestDb();
    await finishSetup(fresh, "Z");
    await expect(on(fresh)("select public.restore_data($1, $2, $2)", [data, wrapped("A")])).rejects.toThrow(/check constraint/);
    expect(Object.values(await counts(on(fresh))).every((count) => count === 0)).toBe(true);
    expect(await on(fresh)("select distinct salt from public.vault_keys")).toEqual([{ salt: "Z".repeat(24) }]);
  });

  it("পুরনো backup-এ নতুন column না থাকলেও, আর file ছাড়া backup-ও ফেরে", async () => {
    await fill();
    const data = await exported(run);
    for (const row of data.tasks) for (const column of ["priority", "project_id", "started_at"]) delete row[column];
    for (const table of ["budgets", "loans", "loan_payments", "projects", "expiries", "goals", "habits", "habit_logs", "journal_entries", "contacts", "bookmarks", "courses", "study_logs"]) delete data[table];
    data.documents = [];
    const fresh = await createTestDb();
    await finishSetup(fresh, "Z");
    await on(fresh)("select public.restore_data($1, $2, $2)", [data, wrapped("A")]);
    expect(await on(fresh)("select distinct priority from public.tasks")).toEqual([{ priority: 2 }]);
    expect(await on(fresh)("select count(*)::int as n from public.transactions where receipt_id is not null")).toEqual([{ n: 0 }]);
  });
});

describe("Recurring entry (M06)", () => {
  it("বাকি থাকা সব entry একবারই যোগ হয়", async () => {
    const account = await newId("insert into public.accounts (name, type) values ('Bank', 'bank')");
    const [{ start }] = await run<{ start: string }>("select (private.today() - interval '2 months')::date::text as start");
    await run(
      `insert into public.recurring_entries (type, account_id, amount_minor, repeat_rule, anchor, next_on)
       values ('income', $1, 100, 'monthly', $2, $2)`,
      [account, start],
    );
    expect(await run("select public.post_recurring() as n")).toEqual([{ n: 3 }]);
    expect(await run("select public.post_recurring() as n")).toEqual([{ n: 0 }]);
    expect(await run("select count(*)::int as n, count(distinct occurred_on)::int as days from public.transactions")).toEqual([
      { n: 3, days: 3 },
    ]);
    expect(await run("select next_on > private.today() as later from public.recurring_entries")).toEqual([{ later: true }]);

    // One that was deleted by hand does not come back.
    await run("delete from public.transactions where occurred_on = $1", [start]);
    await run("select public.post_recurring()");
    expect(await run("select count(*)::int as n from public.transactions")).toEqual([{ n: 2 }]);
  });
});

describe("Analytics (M07)", () => {
  it("দিনের balance, মাসের যোগফল আর category মেলে", async () => {
    const { food, place } = await fill();
    expect(
      await run("select day::text, balance_minor::int from public.daily_balance('2026-12-09', '2026-12-12')"),
    ).toEqual([
      { day: "2026-12-09", balance_minor: 100000 },
      { day: "2026-12-10", balance_minor: 74950 },
      { day: "2026-12-11", balance_minor: 74950 }, // a transfer changes nothing
      { day: "2026-12-12", balance_minor: 74950 },
    ]);
    expect(await run("select month::text, income_minor::int, expense_minor::int from public.money_by_month('2026-11-20', '2026-12-31')")).toEqual([
      { month: "2026-11-01", income_minor: 0, expense_minor: 0 },
      { month: "2026-12-01", income_minor: 0, expense_minor: 25050 },
    ]);
    expect(await run("select category_id, amount_minor::int from public.spending_by_category('2026-12-01', '2026-12-31')")).toEqual([
      { category_id: food, amount_minor: 25050 },
    ]);
    await run("insert into public.attendance_records (place_id, date, status) values ($1, '2026-12-02', 'late'), ($1, '2026-12-03', 'leave'), ($1, '2026-12-04', 'absent')", [place]);
    const attendance = "select month::text, attended, total from public.attendance_by_month($1, '2026-12-01', '2026-12-31')";
    expect(await run(attendance, [place])).toEqual([{ month: "2026-12-01", attended: 2, total: 3 }]);
    await run("update public.attendance_places set count_late = false");
    expect(await run(attendance, [place])).toEqual([{ month: "2026-12-01", attended: 1, total: 3 }]);
  });
});

describe("Search (M22)", () => {
  const found = async (query: string) =>
    (await run<{ kind: string }>("select kind from public.search_all($1)", [query])).map((row) => row.kind).sort();

  it("সব module-এ খোঁজে, সব শব্দ মিলতে হয়", async () => {
    await fill();
    expect(await found("খাবার")).toEqual(["transaction"]);
    await run("insert into public.bills (name, amount_minor, cycle, anchor, next_due_on) values ('Hosting', 100, 'yearly', '2027-01-01', '2027-01-01')");
    expect(await found("hosting")).toEqual(["bill"]);
    expect(await found("250.5")).toEqual(["transaction"]);
    expect(await found("CAPSTONE ewu")).toEqual(["note"]);
    expect(await found("বাজার memo")).toEqual(["document"]);
    expect(await found("cse")).toEqual(["place"]);
    expect(await found("rahim")).toEqual(["loan", "transaction", "transaction"]);
    expect(await found("ollyex")).toEqual(["expiry"]);
    expect(await found("amar desk")).toEqual(["project"]);
    expect(await found("laptop")).toEqual(["goal"]);
    expect(await found("হাঁটা")).toEqual(["habit"]);
    expect(await found("0170")).toEqual(["contact"]);
    expect(await found("postgres")).toEqual(["bookmark"]);
    expect(await found("statistics")).toEqual(["course"]);
    expect(await found("bill")).toEqual(["task", "task"]);
    expect(await found("capstone বাজার")).toEqual([]);
    expect(await found("   ")).toEqual([]);
    expect(await found("%")).toEqual([]); // not a wildcard
  });

  it("একই অক্ষর অন্যভাবে লেখা হলেও মেলে", async () => {
    await run("insert into public.notes (title) values ($1)", ["পড়া".normalize("NFD")]);
    expect(await found("পড়া".normalize("NFC"))).toEqual(["note"]);
  });
});
