import { expect, type Page, test } from "@playwright/test";
import { addDays, todayInDhaka } from "../../src/lib/dates";
import { asked, script, SERVICES, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

const today = todayInDhaka();
let problems: string[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  await request.post(`${SERVICES}/test/reset`);
  problems = watchForErrors(page);
  await setUp(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const ask = async (page: Page, text: string) => {
  await page.getByLabel("প্রশ্ন", { exact: true }).fill(text);
  await page.getByRole("button", { name: "পাঠান", exact: true }).click();
};
const allow = async (page: Page, ...names: string[]) => {
  await page.goto("/chat/access");
  for (const name of names) {
    await page.getByRole("switch", { name }).check();
    await expect(page.getByRole("switch", { name })).toBeChecked();
  }
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: "ফিরে যান" }).click();
  await expect(page).toHaveURL("/chat");
};
const money = async () => {
  await sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, n, t, 500000 from private.app_owner, (values ('Cash', 'cash'), ('bKash', 'bkash')) v(n, t)");
  await sql("insert into public.categories (user_id, name, kind) select user_id, 'খাবার', 'expense' from private.app_owner");
  await sql(`insert into public.transactions (user_id, account_id, type, amount_minor, category_id, occurred_on)
    select a.user_id, a.id, 'expense', 12345, c.id, '${today}' from public.accounts a, public.categories c where a.name = 'Cash'`);
};

test("শুরুতে AI কিছুই দেখে না, চালু করলে শুধু সেটুকু, আর যোগফল database দেয়", async ({ page }) => {
  await money();
  await sql("insert into public.tasks (user_id, title) select user_id, 'গোপন কাজ' from private.app_owner");
  await page.goto("/chat");
  await expect(page.getByText(/কোনো data দেখতে পারে না/)).toBeVisible();
  await script([{ text: "নমস্কার, কী জানতে চান?" }]);
  await ask(page, "হ্যালো");
  await expect(page.getByText("নমস্কার, কী জানতে চান?")).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await expect(page.getByText("আজ ১/১২ request")).toBeVisible();
  expect((await asked())[0].body.tools).toBeUndefined();

  await allow(page, "Balance");
  await script([
    { calls: [{ name: "get_money_summary", args: { from: `${today.slice(0, 8)}01`, to: today } }] },
    { text: "এই মাসে **খাবারে** ৳123.45 খরচ হয়েছে।\n\n- [আরও](https://evil.example/?q=1)" },
  ]);
  await page.getByRole("button", { name: "এই মাসে কোথায় বেশি খরচ হলো?" }).click();
  await expect(page.getByText(/৳123\.45 খরচ হয়েছে/)).toBeVisible();
  await expect(page.locator("strong", { hasText: "খাবারে" })).toBeVisible();
  await expect(page.getByRole("log").getByRole("link")).toHaveCount(0); // no link the AI made can be tapped

  const [, first, second] = await asked();
  expect(first.body.tools!.map((tool) => tool.function.name).sort()).toEqual(["find_money_entries", "get_money_summary", "propose_money_entry"]);
  expect(JSON.parse(second.body.messages.at(-1)!.content)).toMatchObject({
    expense: "৳123.45",
    expense_by_category: [{ category: "খাবার", amount: "৳123.45" }],
    balance_now: "৳9,876.55",
  });
  expect(JSON.stringify(await asked())).not.toContain("গোপন কাজ"); // Tasks is still off

  // The chat is still there later, and the next question brings the earlier ones along.
  await page.reload();
  await expect(page.getByText(/৳123\.45 খরচ হয়েছে/)).toBeVisible();
  await ask(page, "আর গত মাসে?");
  await expect(page.getByText("ঠিক আছে।")).toBeVisible();
  expect((await asked()).at(-1)!.body.messages.map(({ role }) => role)).toEqual(["system", "user", "assistant", "user"]);
});

test("Card-এ না চাপলে কিছু save হয় না, চাপলে একবারই হয়", async ({ page }) => {
  await money();
  await sql(`insert into public.attendance_places (user_id, name, weekdays) select user_id, 'CSE400', '{0,1,2,3,4,5,6}' from private.app_owner`);
  await allow(page, "Balance", "Attendance", "Tasks");
  const entries = async () => (await sql("select amount_minor, note from public.transactions where note is not null")).length;

  await script([{ calls: [{ name: "propose_money_entry", args: { type: "expense", amount: 80.5, category: "খাবার", account: "bkash", note: "রিকশা" } }] }]);
  await ask(page, "rickshaw te 80.5 taka gelo bkash theke");
  const card = page.getByRole("region", { name: "ব্যয় ৳80.50" });
  await expect(card).toContainText("bKash");
  await expect(card).toContainText("রিকশা");
  expect(await entries()).toBe(0);
  expect(await asked()).toHaveLength(1); // the card needs no second request
  await card.getByRole("button", { name: "Save করুন" }).click();
  await expect(card.getByText("Save হয়েছে")).toBeVisible();
  expect(await entries()).toBe(1);
  await page.reload();
  await expect(page.getByRole("region", { name: "ব্যয় ৳80.50" }).getByText("Save হয়েছে")).toBeVisible();

  // Two cards at once. One is refused.
  await script([
    {
      calls: [
        { name: "propose_attendance", args: { status: "present" } },
        { name: "propose_task", args: { title: "ছাতা কেনা", due_on: addDays(today, 1), due_time: "17:00" } },
      ],
    },
  ]);
  await ask(page, "aj class e present dao, ar kal 5tay chata kenar kotha mone korao");
  await page.getByRole("region", { name: "CSE400: Present" }).getByRole("button", { name: "হাজিরা দিন" }).click();
  const reminder = page.getByRole("region", { name: "ছাতা কেনা" });
  await expect(reminder).toContainText("আগামীকাল");
  await expect(reminder).toContainText("১৭:০০");
  await reminder.getByRole("button", { name: "বাদ দিন" }).click();
  await expect(reminder.getByText("বাদ দেওয়া হয়েছে")).toBeVisible();
  await expect.poll(async () => (await sql("select status from public.attendance_records")).length).toBe(1);
  expect(await sql("select 1 from public.tasks")).toEqual([]);

  // A second device still shows the card, but it can no longer be used.
  await sql("update public.chat_proposals set status = 'waiting' where kind = 'task'");
  await page.reload();
  await sql("update public.chat_proposals set status = 'saved' where kind = 'task'");
  await page.getByRole("region", { name: "ছাতা কেনা" }).getByRole("button", { name: "Reminder রাখুন" }).click();
  await expect(page.getByText(/আগেই save বা বাদ/)).toBeVisible();
  expect(await sql("select 1 from public.tasks")).toEqual([]);
});

test("গোপন কিছু লিখলে থামায়, আর vault বা locked document কখনো AI-এর কাছে যায় না", async ({ page }) => {
  await page.goto("/vault");
  await unlock(page);
  await page.getByRole("button", { name: /password রাখুন/ }).click();
  await sheet(page).getByLabel("Site বা app").fill("Zebra Bank");
  await sheet(page).getByLabel("Password", { exact: true }).fill("Canoe!77-Zebra");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await sql(`insert into public.documents (user_id, storage_path, mode, category, size, title, mime_type, uploaded_at, id)
    select user_id, user_id || '/33333333-3333-4333-8333-333333333333', 'normal', 'other', 10, 'Zebra রসিদ', 'application/pdf', now(), '33333333-3333-4333-8333-333333333333' from private.app_owner`);
  await sql(`insert into public.documents (user_id, storage_path, mode, category, size, file_iv, meta_ciphertext, meta_iv, uploaded_at, id)
    select user_id, user_id || '/44444444-4444-4444-8444-444444444444', 'locked', 'nid', 10, '${"C".repeat(16)}', '${"LOCKEDMETA".repeat(3)}', '${"C".repeat(16)}', now(), '44444444-4444-4444-8444-444444444444' from private.app_owner`);

  await allow(page, "Balance", "Attendance", "Tasks", "Bills", "Notes", "Documents");
  await script([
    { calls: [{ name: "search_documents", args: { query: "zebra" } }, { name: "get_vault_items", args: {} }] },
    { text: "একটা document পেয়েছি: Zebra রসিদ।" },
  ]);
  await ask(page, "zebra নিয়ে কী আছে?");
  await expect(page.getByText("একটা document পেয়েছি: Zebra রসিদ।")).toBeVisible();

  await ask(page, "facebook password: Kite48x");
  await expect(page.getByText(/password বা code-এর মতো কিছু আছে/)).toBeVisible();
  expect(await asked()).toHaveLength(2); // stopped before it left the browser
  await page.getByRole("button", { name: "মুছে ঠিক করি" }).click();
  await expect(page.getByLabel("প্রশ্ন", { exact: true })).toHaveValue("facebook password: Kite48x");

  const everything = JSON.stringify(await asked());
  expect(everything).toContain("Zebra রসিদ");
  for (const secret of ["Zebra Bank", "Canoe!77", "LOCKEDMETA", "Kite48x"]) expect(everything).not.toContain(secret);
  expect(everything).toContain("There is no such tool");
});

test("সীমা শেষ, থামানো, আর chat মোছা", async ({ page }) => {
  await page.goto("/chat");
  await script([{ status: 429, headers: { "retry-after": "7200" } }]);
  await ask(page, "প্রথম প্রশ্ন");
  await expect(page.getByText(/AI-এর free সীমা এখন শেষ। ২ ঘণ্টা পর/)).toBeVisible();
  await expect(page.getByLabel("প্রশ্ন", { exact: true })).toHaveValue("প্রথম প্রশ্ন"); // nothing to type again

  await script([{ text: "এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ ".repeat(10), slow: 150 }]);
  await page.getByRole("button", { name: "পাঠান", exact: true }).click();
  await expect(page.getByText(/এক দুই তিন/)).toBeVisible();
  await page.getByRole("button", { name: "থামান" }).click();
  await expect(page.getByRole("button", { name: "পাঠান", exact: true })).toBeVisible();

  await sql("update public.ai_usage set requests = 12");
  await ask(page, "আর একটা");
  await expect(page.getByText(/আজকের ১২টা request শেষ/)).toBeVisible();
  expect(await asked()).toHaveLength(2);

  await page.getByRole("button", { name: "নতুন chat" }).click();
  await expect(page).toHaveURL("/chat");
  await expect(page.getByRole("region", { name: "আগের chat" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "প্রথম প্রশ্ন: মুছুন" }).click();
  await expect(page.getByRole("region", { name: "আগের chat" })).toHaveCount(0);
  expect(await sql("select 1 from public.chat_messages")).toEqual([]);
});

test("অন্য site বা login ছাড়া কেউ AI ব্যবহার করতে পারে না", async ({ page, playwright, baseURL }) => {
  await page.goto("/chat");
  const send = (headers: Record<string, string>) =>
    page.request.post("/api/chat", { headers, data: { thread: null, text: "hi", sure: false } });
  expect((await send({ origin: "https://evil.example" })).status()).toBe(403);
  const stranger = await playwright.request.newContext({ baseURL });
  const answer = await stranger.post("/api/chat", { data: { thread: null, text: "hi", sure: false }, headers: { origin: baseURL! }, maxRedirects: 0 });
  expect(answer.status()).toBe(303);
  expect(await asked()).toEqual([]);
});
