import { expect, type Page, test } from "@playwright/test";
import { addDays, todayInDhaka } from "../../src/lib/dates";
import { totp } from "../support/totp.mts";
import {
  addAuthenticator,
  everythingOnTheServer,
  login,
  LOGIN_PASSWORD,
  MASTER_PASSWORD,
  setUp,
  sheet,
  sql,
  SUPABASE,
  unlock,
  watchForErrors,
} from "./helpers";

let problems: string[];
let secret: string;
const today = todayInDhaka();

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
  ({ secret } = await setUp(page));
});
test.afterEach(() => expect(problems).toEqual([]));

const addAccount = () =>
  sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, 'Cash', 'cash', 500000 from private.app_owner");
const quickAdd = (page: Page) => page.getByRole("button", { name: "নতুন যোগ করুন" }).click();

test("Analytics: chart, সংখ্যা, আর tap করলে তালিকা", async ({ page }) => {
  await addAccount();
  await sql("insert into public.categories (user_id, name, kind) select user_id, n, 'expense' from private.app_owner, unnest(array['খাবার','বাসা']) n");
  await sql(`insert into public.transactions (user_id, account_id, type, amount_minor, category_id, occurred_on, note)
    select a.user_id, a.id, 'expense', case c.name when 'বাসা' then 300000 else 100000 end, c.id, '${today}', c.name || ' note'
    from public.accounts a, public.categories c`);
  await sql(`insert into public.transactions (user_id, account_id, type, amount_minor, occurred_on)
    select user_id, id, 'income', 900000, '${today}' from public.accounts`);
  await sql("insert into public.attendance_places (user_id, name) select user_id, 'CSE400' from private.app_owner");
  await sql(`insert into public.attendance_records (user_id, place_id, date, status)
    select user_id, id, '${today}', 'present' from public.attendance_places`);

  await page.goto("/analytics");
  await expect(page.locator(".recharts-line-curve")).toBeVisible();
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
  const spending = page.getByRole("region", { name: "কোন খাতে বেশি খরচ" });
  await expect(spending.getByRole("button", { name: /বাসা/ })).toContainText("৳3,000৭৫%");
  await expect(spending.getByRole("button", { name: /খাবার/ })).toContainText("৳1,000২৫%");
  await expect(page.getByText("Target ৭৫%")).toBeVisible();

  await spending.getByRole("button", { name: /বাসা/ }).click();
  await expect(sheet(page).getByText(/বাসা note/)).toBeVisible();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Tapping a bar opens that month.
  const bars = page.getByRole("region", { name: "মাসে কত আয়, কত ব্যয়" });
  await bars.locator(".recharts-bar-rectangle path").last().click();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await bars.getByText("সংখ্যায় দেখুন").click();
  await expect(bars.getByRole("row").last()).toContainText("৳9,000৳4,000");

  await page.getByRole("link", { name: "নিজে বাছুন" }).click();
  await page.getByLabel("শুরু").fill("2020-01-01");
  await page.getByLabel("শেষ", { exact: true }).fill("2020-01-31");
  await page.getByRole("button", { name: "দেখান" }).click();
  await expect(page.getByText("এই সময়ে কোনো খরচ নেই।")).toBeVisible();
});

test("Recurring entry ও CSV import", async ({ page }) => {
  await addAccount();
  await page.goto("/");
  await quickAdd(page);
  await sheet(page).getByLabel("কত টাকা").fill("500");
  await sheet(page).getByLabel("Note").fill("Internet bill");
  await sheet(page).getByLabel("তারিখ").fill(addDays(today, -1));
  await sheet(page).getByLabel("বারবার হবে?").selectOption("daily");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText("৳4,000", { exact: true })).toBeVisible(); // yesterday and today

  // Two days later, opening the app is enough.
  await sql("update public.recurring_entries set next_on = anchor");
  await sql("delete from public.transactions");
  await page.reload();
  await expect(page.getByText("২টা recurring entry যোগ হয়েছে")).toBeVisible();
  await page.goto("/money/recurring");
  await page.getByRole("button", { name: /Internet bill/ }).click();
  await sheet(page).getByRole("button", { name: "থামিয়ে দিন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, থামান" }).click();
  await expect(page.getByRole("button", { name: /Internet bill/ })).toHaveCount(0);

  await page.goto("/money/import");
  const csv = "Date,Description,Debit,Credit\n25/12/2026,ATM,\"2,000.00\",\n26/12/2026,Salary,,45000\nভুল,x,1,\n";
  const choose = () => page.getByLabel(/file বাছুন/).setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await choose();
  await expect(page.getByText("২টা entry পাওয়া গেছে")).toBeVisible();
  await expect(page.getByText(/১টা লাইন পড়া যায়নি: লাইন ৪/)).toBeVisible();
  await page.getByRole("button", { name: "সব যোগ করুন" }).click();
  await expect(page.getByText("২টা entry যোগ হয়েছে।")).toBeVisible();
  await choose();
  await page.getByRole("button", { name: "সব যোগ করুন" }).click();
  await expect(page.getByText(/২টা আগে থেকেই ছিল/)).toBeVisible();
  expect(await sql("select count(*)::int as n from public.transactions where note in ('ATM', 'Salary')")).toEqual([{ n: 2 }]);
});

test("Notes: autosave, checklist, pin, conflict", async ({ page }) => {
  await page.goto("/notes");
  await page.getByRole("link", { name: "নতুন note" }).click();
  await page.getByLabel("শিরোনাম", { exact: true }).fill("বাজার");
  await page.getByLabel("লেখা", { exact: true }).fill("চাল\nডাল");
  await page.getByLabel("লেখা", { exact: true }).selectText();
  await page.getByRole("button", { name: "Checklist" }).click();
  await expect(page.getByText("Save হয়েছে")).toBeVisible();
  await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
  await page.getByText("দেখুন", { exact: true }).click();
  await page.getByRole("checkbox", { name: "চাল" }).check();
  await page.getByRole("button", { name: "উপরে আটকে রাখুন" }).click();
  await expect(page.getByText("Save হয়েছে")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "চাল" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "ডাল" })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "উপরে আটকে রাখুন" })).toHaveAttribute("aria-pressed", "true");

  // Leaving right after typing must not lose the last words.
  await page.getByText("লিখুন", { exact: true }).click();
  await page.getByLabel("লেখা", { exact: true }).fill("শেষ কথা");
  await page.getByRole("link", { name: "ফিরে যান" }).click();
  await expect(page).toHaveURL("/notes");
  await expect(page.getByRole("link", { name: /বাজার.*শেষ কথা/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("শেষ কথা")).toBeVisible();
  await page.reload();
  await expect(page.getByText("শেষ কথা")).toBeVisible();

  await sql("update public.notes set version = version + 1, body = 'অন্য device থেকে'");
  await page.getByText("লিখুন", { exact: true }).click();
  await page.getByLabel("লেখা", { exact: true }).fill("এটা যেন ওটাকে না মোছে");
  await expect(page.getByText(/অন্য device-এ বদলে গেছে/)).toBeVisible();
  expect((await sql<{ body: string }>("select body from public.notes"))[0].body).toBe("অন্য device থেকে");
});

test("Search: সব module, আর vault শুধু খোলা থাকলে browser-এর ভেতরে", async ({ page }) => {
  await addAccount();
  await sql(`insert into public.transactions (user_id, account_id, type, amount_minor, occurred_on, note) select user_id, id, 'expense', 25050, '${today}', 'octopus খেলনা' from public.accounts`);
  await sql("insert into public.notes (user_id, title) select user_id, 'Octopus তথ্য' from private.app_owner");
  await sql("insert into public.tasks (user_id, title) select user_id, 'octopus কেনা' from private.app_owner");
  await page.goto("/vault");
  await unlock(page);
  await page.getByRole("button", { name: /password রাখুন/ }).click();
  await sheet(page).getByLabel("Site বা app").fill("Octopus Energy");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);

  await page.goto("/");
  await page.getByRole("link", { name: "সব জায়গায় খুঁজুন" }).click();
  const box = page.getByLabel("সব জায়গায় খুঁজুন");
  await box.fill("octopus");
  await expect(page.getByRole("region", { name: "টাকা" }).getByRole("link")).toContainText("৳250.50");
  await expect(page.getByRole("region", { name: "Notes" }).getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Tasks" }).getByRole("link")).toHaveCount(1);
  await expect(page.getByText("Octopus Energy")).toHaveCount(0);
  await page.getByRole("button", { name: "Vault-এও খুঁজুন" }).click();
  await unlock(page);
  await expect(page.getByRole("region", { name: "Vault" }).getByRole("link", { name: "Octopus Energy" })).toBeVisible();
  await box.fill("octopus নেই-এমন");
  await expect(page.getByText(/কোথাও নেই/)).toBeVisible();
});

test("Settings: password বদল, authenticator বাদ, Activity Log", async ({ page, browser }) => {
  const NEW = "সবুজ মাঠে সাদা ঘোড়া 88";
  // Another device is signed in too.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage, LOGIN_PASSWORD);
  await otherPage.getByLabel("৬ সংখ্যার code").fill(totp(secret));
  await otherPage.getByRole("button", { name: "খুলুন" }).click();
  await expect(otherPage).toHaveURL("/");

  await page.goto("/setup/backup");
  const backupSecret = await addAuthenticator(page);
  await expect(page).toHaveURL("/settings");

  await page.getByRole("button", { name: "Login password বদলান" }).click();
  const change = async (current: string) => {
    await sheet(page).getByLabel("এখনকার password", { exact: true }).fill(current);
    await sheet(page).getByLabel("নতুন password", { exact: true }).fill(NEW);
    await sheet(page).getByLabel("নতুনটা আবার লিখুন", { exact: true }).fill(NEW);
    await sheet(page).getByRole("button", { name: "Password বদলান" }).click();
  };
  await change("not my password 123");
  await expect(sheet(page).getByText("এখনকার password মেলেনি।")).toBeVisible();
  await change(LOGIN_PASSWORD);
  await expect(sheet(page)).toHaveCount(0);

  await page.getByRole("button", { name: "প্রধান authenticator" }).click();
  await sheet(page).getByRole("button", { name: "এই authenticator বাদ দিন" }).click();
  await sheet(page).getByRole("button", { name: "আছে, বাদ দিন" }).click();
  await expect(page.getByRole("button", { name: "প্রধান authenticator" })).toHaveCount(0);
  await expect(page.getByText("Backup authenticator", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "সব দেখুন" }).click();
  for (const text of ["Login password বদল", "Authenticator যোগ", "Authenticator বাদ", "Setup শেষ"]) {
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  }
  const server = await everythingOnTheServer();
  expect(server.slice(server.indexOf('"action"'))).not.toContain(MASTER_PASSWORD);

  // The new password and the remaining authenticator work together.
  await page.goto("/more");
  await page.getByRole("button", { name: "Logout করুন" }).click();
  await expect(page).toHaveURL("/login");
  await login(page, LOGIN_PASSWORD);
  await expect(page.getByRole("alert").filter({ hasText: "মেলেনি" })).toBeVisible();
  await login(page, NEW);
  await page.getByLabel("৬ সংখ্যার code").fill(totp(backupSecret));
  await page.getByRole("button", { name: "খুলুন" }).click();
  await expect(page).toHaveURL("/");
  await other.close();
});
