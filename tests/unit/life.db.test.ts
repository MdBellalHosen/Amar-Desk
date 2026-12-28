import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { type Caller, createTestDb, OWNER, runAs } from "../support/db.mts";

let db: PGlite;
const as = (caller: Caller) => async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  runAs(db, caller, async (tx) => (await tx.query<T>(sql, params)).rows);
const run = as({ role: "authenticated", sub: OWNER.id, aal: "aal2" });
const cron = as({ role: "service_role" });
const newId = async (sql: string, params: unknown[] = []) => (await run<{ id: string }>(`${sql} returning id`, params))[0].id;

beforeEach(async () => {
  db = await createTestDb();
});

it("Goal (M11): যোগ-বিয়োগ হয়, শূন্যের নিচে নামে না", async () => {
  const goal = await newId("insert into public.goals (title, kind, target) values ('Laptop', 'money', 100000)");
  for (const amount of [40000, 5000, -10000, -90000]) await run("select public.add_to_goal($1, $2)", [goal, amount]);
  expect(await run("select current from public.goals")).toEqual([{ current: 0 }]);
  await expect(run("insert into public.goals (title, kind, unit, target) values ('x', 'money', 'বই', 1)")).rejects.toThrow(/check/);
});

describe("Habit streak (M16)", () => {
  const today = "private.today()";
  const habit = (frequency: string, times = 1) =>
    newId("insert into public.habits (name, frequency, times_per_week) values ('x', $1, $2)", [frequency, times]);
  const log = (id: string, days: number[], from = today) =>
    run(`insert into public.habit_logs (habit_id, date) select $1, ${from} - n from unnest($2::int[]) n`, [id, days]);
  const stats = async () => (await run("select current_streak, best_streak from public.habit_stats()"))[0];

  it("একটা দিনও না থাকলে শূন্য", async () => {
    await habit("daily");
    expect(await stats()).toEqual({ current_streak: 0, best_streak: 0 });
  });

  it("আজ এখনো না হলেও streak ভাঙে না, কাল বাদ গেলে ভাঙে", async () => {
    const id = await habit("daily");
    await log(id, [1, 2, 3, 10, 11, 12, 13, 14]);
    expect(await stats()).toEqual({ current_streak: 3, best_streak: 5 });
    await log(id, [0]);
    expect(await stats()).toEqual({ current_streak: 4, best_streak: 5 });
    await run("delete from public.habit_logs where date >= private.today() - 1");
    expect(await stats()).toEqual({ current_streak: 0, best_streak: 5 });
  });

  it("সাপ্তাহিক habit সপ্তাহ গোনে, আর সপ্তাহে যতবার দরকার ততবার হলে তবেই", async () => {
    const id = await habit("weekly", 2);
    const sunday = "private.week_of(private.today())";
    await log(id, [7, 5, 14, 13, 12, 28, 27], sunday); // days before this Sunday: two whole weeks, a gap, one more
    await log(id, [21], sunday); // only once in that week
    expect(await stats()).toEqual({ current_streak: 2, best_streak: 2 });
    await run("delete from public.habit_logs where date = private.week_of(private.today()) - 7");
    expect(await stats()).toEqual({ current_streak: 0, best_streak: 1 });
  });

  it("দিন ধরে তালিকা দেয়, ফাঁকা দিন বাদে", async () => {
    const [a, b] = [await habit("daily"), await habit("weekly")];
    await run("insert into public.habit_logs (habit_id, date) values ($1, '2026-12-01'), ($2, '2026-12-01'), ($1, '2026-12-03')", [a, b]);
    expect(await run("select day::text, habit_ids from public.habit_days('2026-12-01', '2026-12-02')")).toEqual([
      { day: "2026-12-01", habit_ids: [a, b].sort() },
    ]);
  });

  it("একই দিন দুইবার লেখা যায় না, সপ্তাহ রবিবারে শুরু", async () => {
    const id = await habit("daily");
    await log(id, [0]);
    await expect(log(id, [0])).rejects.toThrow(/duplicate/);
    expect(await run("select private.week_of('2026-12-28')::text as a, private.week_of('2026-12-27')::text as b")).toEqual([
      { a: "2026-12-27", b: "2026-12-27" },
    ]);
  });
});

describe("Contacts (M18)", () => {
  const add = (name: string, month: number, day: number, year: number | null = null) =>
    run("insert into public.contacts (name, birth_month, birth_day, birth_year) values ($1, $2, $3, $4)", [name, month, day, year]);
  const birthdays = (from: string, to: string) =>
    run("select title, happens_on::text as day from public.calendar_events($1, $2) where kind = 'birthday' order by day", [from, to]);

  it("জন্মদিন প্রতি বছর আসে, ২৯ ফেব্রুয়ারিও", async () => {
    await add("Rahim", 2, 29);
    await add("Karim", 12, 31, 1998);
    await add("Nadia", 1, 1);
    expect(await birthdays("2027-02-01", "2027-02-28")).toEqual([{ title: "Rahim", day: "2027-02-28" }]);
    expect(await birthdays("2028-02-01", "2028-02-29")).toEqual([{ title: "Rahim", day: "2028-02-29" }]);
    expect(await birthdays("2026-12-31", "2027-01-01")).toEqual([
      { title: "Karim", day: "2026-12-31" },
      { title: "Nadia", day: "2027-01-01" },
    ]);
  });

  it("যে তারিখ নেই, বা ফোনে অক্ষর, তা রাখে না", async () => {
    await expect(add("x", 2, 30)).rejects.toThrow();
    await expect(add("x", 2, 29, 2027)).rejects.toThrow();
    await expect(run("insert into public.contacts (name, birth_year) values ('x', 1998)")).rejects.toThrow(/check/);
    await expect(run("insert into public.contacts (name, phone) values ('x', 'javascript:1')")).rejects.toThrow(/check/);
  });

  it("জন্মদিনে একবার মনে করায়", async () => {
    // 9:00 in Dhaka is the moment, so take the day whose 9:00 passed within the last day.
    await run(`insert into public.contacts (name, birth_month, birth_day)
      select 'Rahim', extract(month from d), extract(day from d)
      from (select ((now() at time zone 'Asia/Dhaka') - interval '9 hours')::date as d) t`);
    await run("insert into public.contacts (name) values ('তারিখ নেই')");
    expect(await cron("select source_type, title from public.claim_reminders()")).toEqual([{ source_type: "birthday", title: "Rahim" }]);
    expect(await cron("select 1 from public.claim_reminders()")).toEqual([]);
  });
});

it("Bookmark (M19): একই link একবার, আর শুধু http বা https", async () => {
  const add = (url: string) => run("insert into public.bookmarks (url, title) values ($1, 'x')", [url]);
  await add("https://example.com/");
  await expect(add("https://example.com/")).rejects.toThrow(/duplicate/);
  await expect(add("javascript:alert(1)")).rejects.toThrow(/check/);
});

it("Learning (M20): সময় ও lesson যোগ হয়, মোটের বেশি নয়", async () => {
  const course = await newId("insert into public.courses (title, lessons_total, lessons_before) values ('Statistics', 10, 3)");
  const log = (minutes: number, lessons: number, on = "private.today()") =>
    run(`select public.log_study($1, $2, $3, ${on})`, [course, minutes, lessons]);
  await log(45, 2);
  await log(30, 0);
  await log(60, 4, "private.week_of(private.today()) - 1");
  expect(await run("select lessons_done, minutes_total, minutes_week from public.course_stats()")).toEqual([
    { lessons_done: 9, minutes_total: 135, minutes_week: 75 },
  ]);
  await expect(log(10, 2)).rejects.toThrow(/more lessons/);
  await expect(log(0, 0)).rejects.toThrow(/check/);
  const open = await newId("insert into public.courses (title) values ('শেষ নেই')");
  await run("select public.log_study($1, 0, 500, private.today())", [open]);
});

it("Journal (M17): দিনে একটা, আর search তা চেনে না", async () => {
  const add = (date: string) =>
    run("insert into public.journal_entries (id, entry_date, ciphertext, iv) values (gen_random_uuid(), $1, $2, $3)", [
      date,
      "J".repeat(24),
      "C".repeat(16),
    ]);
  await add("2026-12-28");
  await expect(add("2026-12-28")).rejects.toThrow(/duplicate/);
  expect(await run("select * from public.search_all('jjjj')")).toEqual([]);
});
