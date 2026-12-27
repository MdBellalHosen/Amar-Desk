import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, OWNER, runAs, type Caller } from "../support/db.mts";

const admin: Caller = { role: "authenticated", sub: OWNER.id, aal: "aal2" };
let db: PGlite;
const run = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  runAs(db, admin, async (tx) => (await tx.query<T>(sql, params)).rows);

beforeEach(async () => {
  db = await createTestDb();
});

describe("Balance (M06)", () => {
  let cash: string;
  let bkash: string;
  const add = (account: string, type: string, amount: number, on = "2026-12-28") =>
    run("insert into public.transactions (account_id, type, amount_minor, occurred_on) values ($1,$2,$3,$4)", [
      account, type, amount, on,
    ]);
  const balances = async () => {
    const rows = await run<{ account_id: string; balance_minor: number }>("select * from public.account_balances()");
    const of = (id: string) => Number(rows.find((row) => row.account_id === id)!.balance_minor);
    return { cash: of(cash), bkash: of(bkash), total: of(cash) + of(bkash) };
  };

  beforeEach(async () => {
    const account = async (name: string, opening: number) =>
      (await run<{ id: string }>(
        "insert into public.accounts (name, type, opening_minor) values ($1, $1, $2) returning id",
        [name, opening],
      ))[0].id;
    cash = await account("cash", 100_000);
    bkash = await account("bkash", 0);
  });

  it("Balance = opening + income − expense + transfer in − transfer out ± adjustment", async () => {
    await add(cash, "income", 50_000);
    await add(cash, "expense", 12_345);
    await add(cash, "adjustment_in", 1_000);
    await add(cash, "adjustment_out", 500);
    await run("select public.save_transfer($1, $2, 30000, '2026-12-28')", [cash, bkash]);
    expect(await balances()).toEqual({ cash: 108_155, bkash: 30_000, total: 138_155 });
  });

  it("Transfer করলে মোট balance বদলায় না, আয় বা ব্যয়েও আসে না", async () => {
    const before = await balances();
    await run("select public.save_transfer($1, $2, 25050, '2026-12-28', 'bKash cash in')", [cash, bkash]);
    expect((await balances()).total).toBe(before.total);
    expect(await run("select * from public.month_totals('2026-12-28')")).toEqual([
      { income_minor: 0, expense_minor: 0 },
    ]);
  });

  it("Transfer বদলালে দুই দিকই বদলায়, মুছলে দুই দিকই মোছে", async () => {
    await run("select public.save_transfer($1, $2, 1000, '2026-12-28')", [cash, bkash]);
    const [{ transfer_id }] = await run<{ transfer_id: string }>("select transfer_id from public.transactions");
    await run("select public.save_transfer($1, $2, 4000, '2026-12-27', null, $3)", [bkash, cash, transfer_id]);
    expect(await balances()).toEqual({ cash: 104_000, bkash: -4_000, total: 100_000 });
    await run("delete from public.transactions where transfer_id = $1", [transfer_id]);
    expect(await balances()).toEqual({ cash: 100_000, bkash: 0, total: 100_000 });
  });

  it("অর্ধেক transfer কোনোভাবেই থাকে না", async () => {
    await run("select public.save_transfer($1, $2, 1000, '2026-12-28')", [cash, bkash]);
    const broken = /two matching sides/;
    await expect(run("delete from public.transactions where type = 'transfer_in'")).rejects.toThrow(broken);
    await expect(run("update public.transactions set amount_minor = 9 where type = 'transfer_in'")).rejects.toThrow(broken);
    await expect(run("select public.save_transfer($1, $1, 1000, '2026-12-28')", [cash])).rejects.toThrow(broken);
    expect((await balances()).total).toBe(100_000);
  });

  it("মাসের হিসাব শুধু ওই মাসের", async () => {
    await add(cash, "expense", 100, "2026-11-30");
    await add(cash, "expense", 200, "2026-12-01");
    await add(cash, "expense", 300, "2026-12-31");
    await add(cash, "income", 900, "2027-01-01");
    expect(await run("select * from public.month_totals('2026-12-15')")).toEqual([
      { income_minor: 0, expense_minor: 500 },
    ]);
  });

  it("ভুল amount, ভুল ধরনের category আর পুরো account number নেয় না", async () => {
    await expect(add(cash, "expense", 0)).rejects.toThrow(/check constraint/);
    await expect(add(cash, "expense", -5)).rejects.toThrow(/check constraint/);
    const [{ id }] = await run<{ id: string }>(
      "insert into public.categories (name, kind) values ('Salary', 'income') returning id",
    );
    await expect(
      run(
        "insert into public.transactions (account_id, type, amount_minor, occurred_on, category_id) values ($1,'expense',1,'2026-12-28',$2)",
        [cash, id],
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(run("update public.accounts set last4 = '0171234567890'")).rejects.toThrow(/check constraint/);
  });
});

describe("Attendance (M05)", () => {
  it("একই Place, তারিখ ও session-এ দুইবার entry হয় না", async () => {
    const [{ id }] = await run<{ id: string }>("insert into public.attendance_places (name) values ('CSE') returning id");
    const mark = (session: number) =>
      run("insert into public.attendance_records (place_id, date, session_no, status) values ($1,'2026-12-28',$2,'present')", [id, session]);
    await mark(1);
    await mark(2);
    await expect(mark(1)).rejects.toThrow(/duplicate key/);
  });

  it("গণনায় Leave ও Cancelled আসে না", async () => {
    const [{ id }] = await run<{ id: string }>("insert into public.attendance_places (name) values ('CSE') returning id");
    const statuses = ["present", "present", "late", "absent", "leave", "cancelled"];
    for (const [i, status] of statuses.entries()) {
      await run("insert into public.attendance_records (place_id, date, status) values ($1, date '2026-12-01' + $2::int, $3)", [id, i, status]);
    }
    expect(await run("select present, late, absent from public.attendance_counts()")).toEqual([
      { present: 2, late: 1, absent: 1 },
    ]);
  });
});

describe("Tasks (M12)", () => {
  const next = async (rule: string, anchor: string, after: string) =>
    (await db.query<{ d: string }>("select private.next_occurrence($1,$2,$3)::text as d", [rule, anchor, after])).rows[0].d;

  it.each([
    ["daily", "2026-12-01", "2026-12-28", "2026-12-29"],
    ["weekly", "2026-12-07", "2026-12-07", "2026-12-14"],
    ["weekly", "2026-12-07", "2026-12-30", "2027-01-04"],
    ["monthly", "2026-01-31", "2026-01-31", "2026-02-28"],
    ["monthly", "2026-01-31", "2026-02-28", "2026-03-31"],
    ["monthly", "2026-11-15", "2026-12-20", "2027-01-15"],
    ["yearly", "2024-02-29", "2026-12-28", "2027-02-28"],
    ["yearly", "2024-02-29", "2027-02-28", "2028-02-29"],
  ])("%s: %s থেকে শুরু, %s-এর পরেরটা %s", async (rule, anchor, after, expected) => {
    expect(await next(rule, anchor, after)).toBe(expected);
  });

  it("Recurring task শেষ করলে পরেরটা আসে, ফিরিয়ে আনলে সেটা চলে যায়", async () => {
    const [{ id }] = await run<{ id: string }>(
      `insert into public.tasks (title, due_on, repeat_rule, subtasks)
       values ('Bill', '2099-01-31', 'monthly', '[{"title":"a","done":true}]') returning id`,
    );
    const open = () => run("select due_on::text, subtasks from public.tasks where done_at is null");

    await run("select public.complete_task($1)", [id]);
    await run("select public.complete_task($1)", [id]); // a double tap changes nothing
    expect(await open()).toEqual([{ due_on: "2099-02-28", subtasks: [{ title: "a", done: false }] }]);

    await run("select public.reopen_task($1)", [id]);
    expect(await open()).toEqual([{ due_on: "2099-01-31", subtasks: [{ title: "a", done: true }] }]);
  });

  it("তারিখ ছাড়া repeat হয় না", async () => {
    await expect(run("insert into public.tasks (title, repeat_rule) values ('x', 'daily')")).rejects.toThrow(/repeat_needs_date/);
  });
});
