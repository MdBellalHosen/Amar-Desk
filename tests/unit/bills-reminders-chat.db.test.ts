import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { type Caller, createTestDb, OWNER, runAs } from "../support/db.mts";

let db: PGlite;
const as = (caller: Caller) => async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  runAs(db, caller, async (tx) => (await tx.query<T>(sql, params)).rows);
const run = as({ role: "authenticated", sub: OWNER.id, aal: "aal2" });
const cron = as({ role: "service_role" });

let cash: string;
beforeEach(async () => {
  db = await createTestDb();
  [{ id: cash }] = await run<{ id: string }>("insert into public.accounts (name, type) values ('Cash', 'cash') returning id");
});

const day = (value: unknown) => new Date(value as string).toISOString().slice(0, 10);
const bill = async (due: string, cycle = "monthly", remind: number | null = 1) =>
  (
    await run<{ id: string }>(
      "insert into public.bills (name, amount_minor, cycle, anchor, next_due_on, remind_days) values ('Internet', 120000, $1, $2, $2, $3) returning id",
      [cycle, due, remind],
    )
  )[0].id;

describe("Bills (M10)", () => {
  const nextDue = async (id: string) => day((await run("select next_due_on from public.bills where id = $1", [id]))[0].next_due_on);
  const pay = (id: string, due: string, amount = 120000) =>
    run("select public.pay_bill($1, $2, $3, $4, $2)", [id, due, cash, amount]);

  it("Paid চাপলে expense হয় ও পরের তারিখ বসে, মাসের ৩১ তারিখও ঠিক থাকে", async () => {
    const id = await bill("2026-12-31");
    await pay(id, "2026-12-31");
    await pay(id, "2027-01-31", 125000);
    expect(await nextDue(id)).toBe("2027-02-28");
    await pay(id, "2027-02-28");
    expect(await nextDue(id)).toBe("2027-03-31");
    const paid = await run("select type, amount_minor, note from public.transactions order by occurred_on");
    expect(paid).toEqual([120000, 125000, 120000].map((amount_minor) => ({ type: "expense", amount_minor, note: "Internet" })));
  });

  it("দুইবার চাপলে একবারই দেওয়া হয়, আর ফেরালে সব আগের মতো", async () => {
    const id = await bill("2026-12-10");
    await pay(id, "2026-12-10");
    await expect(pay(id, "2026-12-10")).rejects.toThrow(/already paid/);
    expect(await run("select 1 from public.transactions")).toHaveLength(1);
    await run("select public.unpay_bill($1, '2026-12-10')", [id]);
    expect(await nextDue(id)).toBe("2026-12-10");
    expect(await run("select 1 from public.transactions")).toEqual([]);
  });

  it("পরের মাস দেওয়া হয়ে গেলে পুরনোটা ফেরানো যায় না", async () => {
    const id = await bill("2026-12-10");
    await pay(id, "2026-12-10");
    await pay(id, "2027-01-10");
    await expect(run("select public.unpay_bill($1, '2026-12-10')", [id])).rejects.toThrow(/later payment/);
    expect(await run("select 1 from public.transactions")).toHaveLength(2);
  });
});

describe("Reminder (M13)", () => {
  const subscribe = () =>
    run("insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://web.push.apple.com/a', $1, $2)", [
      "A".repeat(87),
      "A".repeat(22),
    ]);
  const waiting = async () => (await db.query<{ w: boolean }>("select private.reminders_waiting() as w")).rows[0].w;
  const dhaka = "(now() at time zone 'Asia/Dhaka')";
  const task = (when: string) =>
    run(`insert into public.tasks (title, due_on, due_time) select 'Call', (${dhaka} ${when})::date, (${dhaka} ${when})::time`);

  it("Task-এর সময় হলে একবারই যায়, আগে বা অনেক পরে নয়", async () => {
    await subscribe();
    await task("+ interval '5 minutes'");
    await task("- interval '3 hours'");
    expect(await waiting()).toBe(false);
    expect(await cron("select * from public.claim_reminders()")).toEqual([]);
    await task("- interval '1 minute'");
    expect(await waiting()).toBe(true);
    const [sent, ...more] = await cron("select * from public.claim_reminders()");
    expect(sent).toMatchObject({ source_type: "task", title: "Call" });
    expect(more).toEqual([]);
    expect(await waiting()).toBe(false);
    expect(await cron("select * from public.claim_reminders()")).toEqual([]);

    await cron("select public.release_reminders($1)", [[sent.id]]); // no device could be reached
    expect(await cron("select * from public.claim_reminders()")).toHaveLength(1);
  });

  it("শেষ হওয়া task আর reminder বন্ধ করা bill চুপ থাকে", async () => {
    await subscribe();
    await task("- interval '1 minute'");
    await run("update public.tasks set done_at = now()");
    const [{ today }] = await run<{ today: string }>(`select ${dhaka}::date::text as today`);
    await bill(today, "monthly", null);
    expect(await waiting()).toBe(false);
  });

  it("Bill আগের দিন ও শেষ দিন মনে করায়, দেওয়া হলে থামে", async () => {
    await subscribe();
    // 9:00 in Dhaka is the moment, so look at a due date whose 9:00 passed within the last day.
    const [{ passed }] = await run<{ passed: string }>(`select (${dhaka} - interval '9 hours')::date::text as passed`);
    const id = await bill(passed, "monthly", 3);
    const tomorrow = await run<{ d: string }>("select ($1::date + 1)::text as d", [passed]);
    await bill(tomorrow[0].d, "yearly", 1);
    const sent = await cron<{ due_on: unknown }>("select * from public.claim_reminders()");
    expect(sent.map((row) => day(row.due_on)).sort()).toEqual([passed, tomorrow[0].d]);
    await db.query("delete from public.reminders");
    await run("select public.pay_bill($1, $2, $3, 100, $2)", [id, passed, cash]);
    expect(await cron("select * from public.claim_reminders()")).toHaveLength(1);
  });

  it("সকালের message দিনে একবার, আর বলার কিছু না থাকলে যায় না", async () => {
    await run("insert into public.tasks (title, due_on) select 'x', private.today()");
    expect(await cron("select * from public.claim_daily()")).toEqual([]); // no device yet
    await subscribe();
    await run("insert into public.tasks (title, due_on) select 'y', private.today() - 2");
    expect(await cron("select tasks_today, tasks_late, bills_today, bills_late from public.claim_daily()")).toEqual([
      { tasks_today: 1, tasks_late: 1, bills_today: 0, bills_late: 0 },
    ]);
    expect(await cron("select * from public.claim_daily()")).toEqual([]);
    await db.query("delete from public.reminders");
    await run("delete from public.tasks");
    expect(await cron("select * from public.claim_daily()")).toEqual([]);
  });

  it("Cron app-কে ডাকে শুধু পাঠানোর কিছু থাকলে, আর সকালে একবার", async () => {
    // PGlite has no pg_cron or pg_net, so these stand in with the same names and arguments.
    await db.exec(`
      create schema cron; create schema net;
      create table cron.job (name text primary key, schedule text, command text);
      create table cron.job_run_details (end_time timestamptz);
      create function cron.schedule(name text, schedule text, command text) returns bigint language sql as
        'insert into cron.job values (name, schedule, command) returning 1::bigint';
      create table net.calls (url text, headers jsonb);
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
        timeout_milliseconds int default 5000) returns bigint language sql as 'insert into net.calls values (url, headers) returning 1::bigint';
      select private.schedule_push();`);
    const tick = async (name: string) => {
      const [{ command }] = (await db.query<{ command: string }>("select command from cron.job where name = $1", [name])).rows;
      await db.exec(command);
      return (await db.query<{ url: string; headers: object }>("delete from net.calls returning *")).rows;
    };
    await subscribe();
    await task("- interval '1 minute'");
    expect(await tick("amar-desk-reminders")).toEqual([]); // notifications were never turned on
    await run("insert into public.push_setup (public_key, private_key, site_url) values ($1, $2, 'https://x.example')", ["A".repeat(87), "A".repeat(43)]);
    const [{ secret }] = (await db.query<{ secret: string }>("select secret from private.cron_secret")).rows;
    const headers = { Authorization: `Bearer ${secret}` };
    expect(await tick("amar-desk-reminders")).toEqual([{ url: "https://x.example/api/cron", headers }]);
    await cron("select * from public.claim_reminders()");
    expect(await tick("amar-desk-reminders")).toEqual([]);
    expect(await tick("amar-desk-morning")).toEqual([{ url: "https://x.example/api/cron?morning=1", headers }]);
    await tick("amar-desk-cron-cleanup");
  });
});

describe("AI-এর হিসাব (M02)", () => {
  it("দৈনিক সীমার পর আর গোনে না", async () => {
    const count = async () => (await run<{ n: number | null }>("select public.count_ai_request('m', 2) as n"))[0].n;
    expect([await count(), await count(), await count()]).toEqual([1, 2, null]);
    await run("select public.add_ai_tokens('m', 500)");
    expect(await run("select requests, tokens from public.ai_usage")).toEqual([{ requests: 2, tokens: 500 }]);
    expect((await run<{ n: number }>("select public.count_ai_request('other', 2) as n"))[0].n).toBe(1);
  });

  it("আয় ও ব্যয়ের যোগফলে transfer আসে না", async () => {
    const [{ id: bkash }] = await run<{ id: string }>("insert into public.accounts (name, type) values ('bKash', 'bkash') returning id");
    await run("insert into public.transactions (account_id, type, amount_minor, occurred_on) values ($1, 'expense', 500, '2026-12-02'), ($1, 'income', 900, '2026-12-03'), ($1, 'expense', 70, '2027-01-01')", [cash]);
    await run("select public.save_transfer($1, $2, 300, '2026-12-05')", [cash, bkash]);
    const [totals] = await run("select * from public.money_totals('2026-12-01', '2026-12-31')");
    expect(totals).toEqual({ income_minor: 900, expense_minor: 500, entries: 2 });
  });
});
