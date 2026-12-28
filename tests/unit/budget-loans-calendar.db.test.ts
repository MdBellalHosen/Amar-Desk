import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { type Caller, createTestDb, OWNER, runAs } from "../support/db.mts";

let db: PGlite;
const as = (caller: Caller) => async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  runAs(db, caller, async (tx) => (await tx.query<T>(sql, params)).rows);
const run = as({ role: "authenticated", sub: OWNER.id, aal: "aal2" });
const cron = as({ role: "service_role" });
const newId = async (sql: string, params: unknown[] = []) => (await run<{ id: string }>(`${sql} returning id`, params))[0].id;

let cash: string;
let food: string;
beforeEach(async () => {
  db = await createTestDb();
  cash = await newId("insert into public.accounts (name, type, opening_minor) values ('Cash', 'cash', 1000000)");
  food = await newId("insert into public.categories (name, kind) values ('খাবার', 'expense')");
});

const balance = async () => Number((await run("select balance_minor from public.account_balances()"))[0].balance_minor);
const spend = (amount: number, on: string, type = "expense", category: string | null = food) =>
  run("insert into public.transactions (account_id, type, amount_minor, category_id, occurred_on) values ($1, $2, $3, $4, $5)", [
    cash,
    type,
    amount,
    category,
    on,
  ]);

describe("Budget (M08)", () => {
  const set = (month: string, limit: number, category = food) =>
    run("insert into public.budgets (category_id, month, limit_minor) values ($1, $2, $3)", [category, month, limit]);
  const status = (month: string) => run("select limit_minor, spent_minor from public.budget_status($1)", [month]);

  it("শুধু ওই মাসের ওই খাতের খরচ গোনে", async () => {
    await set("2026-12-01", 50000);
    await spend(10000, "2026-12-01");
    await spend(5000, "2026-12-31");
    await spend(70000, "2027-01-01");
    await spend(70000, "2026-11-30");
    await spend(70000, "2026-12-10", "expense", null);
    expect(await status("2026-12-15")).toEqual([{ limit_minor: 50000, spent_minor: 15000 }]);
    expect(await status("2027-01-01")).toEqual([]);
  });

  it("এক খাতে এক মাসে একটাই সীমা, আর আয়ের খাতে সীমা বসে না", async () => {
    await set("2026-12-01", 50000);
    await expect(set("2026-12-01", 1)).rejects.toThrow(/duplicate/);
    await expect(set("2026-12-02", 1)).rejects.toThrow(/check/);
    const salary = await newId("insert into public.categories (name, kind) values ('বেতন', 'income')");
    await expect(set("2026-12-01", 1, salary)).rejects.toThrow(/foreign key/);
  });

  it("আগের budget copy হয়, নতুন মাসে বসানোটা বদলায় না", async () => {
    const bus = await newId("insert into public.categories (name, kind) values ('যাতায়াত', 'expense')");
    const old = await newId("insert into public.categories (name, kind, archived_at) values ('পুরনো', 'expense', now())");
    for (const category of [food, bus, old]) await set("2026-10-01", 30000, category); // nothing in November
    await set("2026-12-01", 99000);
    expect(await run("select public.copy_budgets('2026-12-01') as n")).toEqual([{ n: 1 }]);
    const rows = await run("select category_id, limit_minor from public.budgets where month = '2026-12-01' order by limit_minor");
    expect(rows).toEqual([
      { category_id: bus, limit_minor: 30000 },
      { category_id: food, limit_minor: 99000 },
    ]);
    expect(await run("select public.copy_budgets('2026-12-01') as n")).toEqual([{ n: 0 }]);
  });
});

describe("Loans (M09)", () => {
  const save = (args: unknown[]) => run("select public.save_loan($1, $2, $3, $4, $5, $6, $7, $8)", args);
  const lend = async (way = "lent", account: string | null = cash) => {
    await save([null, "Rahim", way, 100000, "2026-12-01", "2027-01-31", null, account]);
    return (await run<{ id: string }>("select id from public.loans order by created_at desc limit 1"))[0].id;
  };
  const pay = (loan: string, amount: number, account: string | null = cash) =>
    run("select public.pay_loan($1, $2, '2026-12-20', $3)", [loan, amount, account]);
  const left = async () => (await run("select paid_minor, left_minor from public.loan_balances()"))[0];

  it("ধার দিলে balance কমে, আংশিক শোধে বাড়ে, আয় বা ব্যয় হয় না", async () => {
    const loan = await lend();
    expect(await balance()).toBe(900000);
    await pay(loan, 40000);
    expect(await balance()).toBe(940000);
    expect(await left()).toEqual({ paid_minor: 40000, left_minor: 60000 });
    expect(await run("select income_minor, expense_minor from public.month_totals('2026-12-01')")).toEqual([
      { income_minor: 0, expense_minor: 0 },
    ]);
    const days = await run("select balance_minor from public.daily_balance('2026-12-01', '2026-12-20')");
    expect(days.at(0)).toEqual({ balance_minor: 900000 });
    expect(days.at(-1)).toEqual({ balance_minor: 940000 });
    expect(await run("select type, note from public.transactions order by occurred_on")).toEqual([
      { type: "loan_out", note: "Rahim" },
      { type: "loan_in", note: "Rahim" },
    ]);
  });

  it("ধার নিলে উল্টোটা", async () => {
    const loan = await lend("borrowed");
    expect(await balance()).toBe(1100000);
    await pay(loan, 100000);
    expect(await balance()).toBe(1000000);
    expect(await left()).toEqual({ paid_minor: 100000, left_minor: 0 });
  });

  it("বাকির বেশি শোধ হয় না, আর শোধ হওয়া টাকার নিচে নামানো যায় না", async () => {
    const loan = await lend();
    await pay(loan, 60000);
    await expect(pay(loan, 60000)).rejects.toThrow(/more than what is left/);
    await expect(save([loan, "Rahim", "lent", 50000, "2026-12-01", null, null, null])).rejects.toThrow(/already paid/);
    expect(await balance()).toBe(960000);
  });

  it("বদলালে Balance-এর entry-ও বদলায়, দিক বদলায় না", async () => {
    const loan = await lend();
    await pay(loan, 10000);
    await save([loan, "Karim", "borrowed", 120000, "2026-12-02", null, "হাতে দেওয়া", null]);
    expect(await balance()).toBe(890000);
    expect(await run("select person, direction, due_on from public.loans")).toEqual([
      { person: "Karim", direction: "lent", due_on: null },
    ]);
    expect(await run("select distinct note from public.transactions")).toEqual([{ note: "Karim" }]);
  });

  it("পুরনো ধার account ছাড়া লেখা যায়, আর শোধ মুছলে বা ধার মুছলে balance আগের মতো হয়", async () => {
    const loan = await lend("lent", null);
    expect(await balance()).toBe(1000000);
    await pay(loan, 10000, null);
    await pay(loan, 20000);
    expect(await balance()).toBe(1020000);
    const [{ id }] = await run("select id from public.loan_payments where transaction_id is not null");
    await run("select public.delete_loan_payment($1)", [id]);
    expect(await balance()).toBe(1000000);
    expect(await left()).toEqual({ paid_minor: 10000, left_minor: 90000 });

    const other = await lend();
    await pay(other, 5000);
    await run("select public.delete_loan($1)", [other]);
    expect(await balance()).toBe(1000000);
    expect(await run("select 1 from public.loans")).toHaveLength(1);
    expect(await run("select 1 from public.loan_payments")).toHaveLength(1);
  });
});

describe("Projects (M15)", () => {
  const stage = async (id: string) =>
    (await run<{ s: string }>(
      "select case when done_at is not null then 'done' when started_at is not null then 'doing' else 'todo' end as s from public.tasks where id = $1",
      [id],
    ))[0].s;

  it("Todo, Doing, Done-এ যাওয়া-আসা করে", async () => {
    const project = await newId("insert into public.projects (name) values ('Amar Desk')");
    const task = await newId("insert into public.tasks (title, project_id) values ('Test লেখা', $1)", [project]);
    for (const next of ["doing", "done", "doing", "done", "todo"]) {
      await run("select public.move_task($1, $2)", [task, next]);
      expect(await stage(task)).toBe(next);
    }
    await run("delete from public.projects");
    expect(await run("select project_id from public.tasks")).toEqual([{ project_id: null }]); // the task stays
  });

  it("বারবার আসা কাজ একই project-এ, Todo-তে ফেরে", async () => {
    const project = await newId("insert into public.projects (name) values ('Amar Desk')");
    const task = await newId(
      "insert into public.tasks (title, project_id, due_on, repeat_rule) values ('Backup দেখা', $1, '2026-12-01', 'weekly')",
      [project],
    );
    await run("select public.move_task($1, 'doing')", [task]);
    await run("select public.move_task($1, 'done')", [task]);
    expect(await run("select project_id, started_at from public.tasks where done_at is null")).toEqual([
      { project_id: project, started_at: null },
    ]);
  });

  it("Link http বা https হতে হবে", async () => {
    await expect(run("insert into public.projects (name, repo_url) values ('x', 'javascript:alert(1)')")).rejects.toThrow(/check/);
  });
});

describe("Calendar (M13)", () => {
  const events = async (from: string, to: string) =>
    (
      await run<{ line: string }>(
        "select concat_ws(' ', happens_on, kind, title, case when done then 'done' end) as line from public.calendar_events($1, $2) order by happens_on, kind, title",
        [from, to],
      )
    ).map((row) => row.line);

  it("Task, bill, ধার ও মেয়াদ তারিখ অনুযায়ী এক জায়গায়", async () => {
    await run("insert into public.tasks (title, due_on, repeat_rule) values ('বাসা ভাড়া', '2099-01-31', 'monthly')");
    await run("insert into public.tasks (title, due_on, done_at) values ('জমা', '2099-02-03', now())");
    await run("insert into public.tasks (title) values ('তারিখ ছাড়া')");
    const bill = await newId(
      "insert into public.bills (name, amount_minor, cycle, anchor, next_due_on) values ('Internet', 100, 'monthly', '2099-01-05', '2099-01-05')",
    );
    await run("select public.pay_bill($1, '2099-01-05', $2, 100, '2099-01-05')", [bill, cash]);
    await run("select public.save_loan(null, 'Rahim', 'lent', 100, '2099-01-01', '2099-02-10', null)");
    await run("insert into public.expiries (title, kind, expires_on) values ('ollyex.com', 'domain', '2099-02-20')");
    const file = "33333333-3333-4333-8333-333333333333";
    await run(
      `insert into public.documents (id, storage_path, mode, category, size, expires_on, file_iv, meta_ciphertext, meta_iv, uploaded_at)
       values ($1, $2, 'locked', 'passport', 10, '2099-02-21', $3, $4, $3, now())`,
      [file, `${OWNER.id}/${file}`, "C".repeat(16), "B".repeat(24)],
    );
    expect(await events("2099-02-01", "2099-02-28")).toEqual([
      "2099-02-03 task জমা done",
      "2099-02-05 bill Internet",
      "2099-02-10 loan Rahim",
      "2099-02-20 expiry ollyex.com",
      "2099-02-21 document", // no name: only an open vault knows it
      "2099-02-28 task বাসা ভাড়া",
    ]);
    expect(await events("2099-01-01", "2099-01-31")).toEqual(["2099-01-05 bill Internet done", "2099-01-31 task বাসা ভাড়া"]);
    expect(await events("2099-12-01", "2099-12-31")).toEqual(["2099-12-05 bill Internet", "2099-12-31 task বাসা ভাড়া"]);
  });

  it("শোধ হওয়া ধার আর archive করা class থাকে না, class যোগ করার আগের দিনে দেখায় না", async () => {
    await run("select public.save_loan(null, 'Rahim', 'lent', 100, '2099-01-01', '2099-02-10', null)");
    await run("select public.pay_loan(id, 100, '2099-01-02') from public.loans");
    // Sunday and Tuesday. 2099-02-01 is a Sunday.
    await run("insert into public.attendance_places (name, weekdays, created_at) values ('CSE400', '{0,2}', '2099-02-02T20:00:00Z')");
    await run("insert into public.attendance_places (name, weekdays, archived_at) values ('পুরনো', '{0,2}', now())");
    expect(await events("2099-02-01", "2099-02-10")).toEqual([
      "2099-02-03 class CSE400",
      "2099-02-08 class CSE400",
      "2099-02-10 class CSE400",
    ]);
  });
});

describe("মেয়াদ ও ধারের reminder (M21, M09)", () => {
  const dhaka = "(now() at time zone 'Asia/Dhaka')";
  // 9:00 in Dhaka is the moment, so count from the day whose 9:00 passed within the last day.
  const passed = `(${dhaka} - interval '9 hours')::date`;
  const claimed = async () =>
    (await cron<{ source_type: string; title: string | null }>("select source_type, title from public.claim_reminders()"))
      .map((row) => `${row.source_type} ${row.title}`)
      .sort();

  it("৩০, ৭ ও ১ দিন আগে একবার করে", async () => {
    for (const days of [30, 29, 8, 7, 1, 0]) {
      await run(`insert into public.expiries (title, kind, expires_on) select '${days}', 'domain', ${passed} + ${days}`);
    }
    expect(await claimed()).toEqual(["expiry 1", "expiry 30", "expiry 7"]);
    expect(await claimed()).toEqual([]);
  });

  it("Document-ও, তবে locked হলে নাম ছাড়া, আর Trash-এ থাকলে নয়", async () => {
    const add = (id: string, title: string | null, extra = "") => {
      const locked = title === null;
      return run(
        `insert into public.documents (id, storage_path, mode, category, size, title, mime_type, file_iv, meta_ciphertext, meta_iv, uploaded_at, expires_on, deleted_at)
         select $1, $2, $3, 'other', 10, $4, $5, $6, $7, $6, now(), ${passed} + 7, ${extra || "null"}`,
        [
          id,
          `${OWNER.id}/${id}`,
          locked ? "locked" : "normal",
          title,
          locked ? null : "application/pdf",
          locked ? "C".repeat(16) : null,
          locked ? "B".repeat(24) : null,
        ],
      );
    };
    await add("33333333-3333-4333-8333-333333333331", "ভাড়ার চুক্তি");
    await add("33333333-3333-4333-8333-333333333332", null);
    await add("33333333-3333-4333-8333-333333333333", "মোছা", "now()");
    expect(await claimed()).toEqual(["document null", "document ভাড়ার চুক্তি"]);
  });

  it("ধার আগের দিন ও শেষ দিন মনে করায়, শোধ হলে থামে", async () => {
    await run(`select public.save_loan(null, 'আজ', 'lent', 100, ${passed} - 5, ${passed}, null)`);
    await run(`select public.save_loan(null, 'কাল', 'borrowed', 100, ${passed} - 5, ${passed} + 1, null)`);
    await run(`select public.save_loan(null, 'শোধ', 'lent', 100, ${passed} - 5, ${passed}, null)`);
    await run("select public.pay_loan(id, 100, private.today()) from public.loans where person = 'শোধ'");
    expect(await claimed()).toEqual(["loan আজ", "loan কাল"]);
  });
});
