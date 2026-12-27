import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { monthOf, todayInDhaka, WEEKDAYS } from "../../src/lib/dates";
import { setUp, SUPABASE, watchForErrors } from "./helpers";

let problems: string[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
  await setUp(page);
  await page.goto("/");
});
test.afterEach(() => expect(problems).toEqual([]));

const sheet = (page: Page) => page.getByRole("dialog");
const quickAdd = (page: Page) => page.getByRole("button", { name: "নতুন যোগ করুন" }).click();
const save = (page: Page) => sheet(page).getByRole("button", { name: "Save করুন" }).click();
const closed = (page: Page) => expect(sheet(page)).toHaveCount(0);

async function addAccount(page: Page, type: string, opening: string) {
  await page.goto("/money");
  await page.getByRole("button", { name: /account যোগ করুন/i }).click();
  await sheet(page).getByLabel("ধরন").selectOption(type);
  await sheet(page).getByLabel("শুরুর balance").fill(opening);
  await sheet(page).getByRole("button", { name: "Account যোগ করুন" }).click();
  await closed(page);
}

const total = (page: Page) => page.getByText("মোট balance").locator("..");

test("খরচ, আয়, transfer: + button থেকে dashboard পর্যন্ত", async ({ page }) => {
  await quickAdd(page);
  await sheet(page).getByRole("link", { name: "Account যোগ করুন" }).click();
  await expect(page).toHaveURL("/money");
  await closed(page);

  await addAccount(page, "cash", "5,000");
  await addAccount(page, "bkash", "১২০০.৫০");
  await expect(total(page)).toContainText("৳6,200.50");

  // PRD goal 1: amount, category, save.
  await page.goto("/");
  await quickAdd(page);
  await expect(sheet(page).getByLabel("কত টাকা")).toBeFocused();
  await sheet(page).getByLabel("কত টাকা").fill("250.75");
  await sheet(page).getByText("খাবার", { exact: true }).click();
  await save(page);
  await closed(page);
  await expect(total(page)).toContainText("৳5,949.75");
  await expect(page.getByRole("link", { name: /এই মাসে আয়/ })).toContainText("৳250.75");

  await quickAdd(page);
  await sheet(page).getByText("আয়", { exact: true }).click();
  await sheet(page).getByLabel("কত টাকা").fill("1000");
  await sheet(page).getByText("বেতন", { exact: true }).click();
  await save(page);
  await closed(page);
  await expect(total(page)).toContainText("৳6,949.75");

  await quickAdd(page);
  await sheet(page).getByText("Transfer", { exact: true }).click();
  await sheet(page).getByLabel("কত টাকা").fill("500");
  await sheet(page).getByLabel("যেখানে").selectOption({ label: "Cash" });
  await save(page);
  await expect(sheet(page).getByText("দুটো আলাদা account বেছে নিন।")).toBeVisible();
  await sheet(page).getByLabel("যেখানে").selectOption({ label: "bKash" });
  await save(page);
  await closed(page);
  await expect(total(page), "a transfer does not change the total").toContainText("৳6,949.75");

  await page.goto("/money");
  await expect(page.getByRole("button", { name: /bKash/ }).first()).toContainText("৳1,700.50");
  await expect(page.getByText("Cash থেকে bKash")).toHaveCount(1);

  // Change the expense, then delete the transfer.
  await page.getByRole("button", { name: /খাবার/ }).click();
  await expect(sheet(page).getByLabel("কত টাকা")).toHaveValue("250.75");
  await expect(sheet(page).getByText("Transfer", { exact: true })).toHaveCount(0);
  await sheet(page).getByLabel("কত টাকা").fill("300");
  await sheet(page).getByLabel("Note").fill("দুপুরের খাবার");
  await save(page);
  await closed(page);
  await expect(total(page)).toContainText("৳6,900.50");
  await expect(page.getByText("Cash, দুপুরের খাবার")).toBeVisible();

  await page.getByRole("button", { name: /Cash থেকে bKash/ }).click();
  await sheet(page).getByRole("button", { name: "মুছে ফেলুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await closed(page);
  await expect(page.getByRole("button", { name: /bKash/ }).first()).toContainText("৳1,200.50");
  await expect(total(page)).toContainText("৳6,900.50");

  // Count the cash by hand: the difference is not an expense.
  await page.getByRole("button", { name: /^Cash/ }).first().click();
  await sheet(page).getByLabel("এখন আসলে কত আছে?").fill("5600");
  await sheet(page).getByRole("button", { name: "Balance মেলান" }).click();
  await closed(page);
  await expect(total(page)).toContainText("৳6,800.50");
  await expect(page.getByText("ব্যয়", { exact: true }).locator("..")).toContainText("৳300");

  await page.getByRole("button", { name: "Balance লুকান" }).click();
  await expect(page.getByText("৳6,800.50")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Balance লুকান" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/৳\d/)).toHaveCount(0);
});

test("Attendance: routine, আজকের হাজিরা, calendar ও CSV", async ({ page }) => {
  const today = todayInDhaka();
  await page.goto("/attendance");
  await page.getByRole("button", { name: "Class বা জায়গা যোগ করুন" }).click();
  await sheet(page).getByLabel("নাম").fill("CSE400");
  for (const day of WEEKDAYS) await sheet(page).getByText(day, { exact: true }).click();
  await sheet(page).getByLabel("দিনে কয়টা session").selectOption("2");
  await save(page);
  await closed(page);

  const first = page.getByRole("group", { name: "CSE400, session ১" });
  const second = page.getByRole("group", { name: "CSE400, session ২" });
  await first.getByRole("button", { name: "Present" }).click();
  await second.getByRole("button", { name: "Absent" }).click();
  await expect(page.getByRole("link", { name: /CSE400/ })).toContainText("৫০%");
  await expect(page.getByRole("link", { name: /CSE400/ })).toContainText("টানা আর ২টা class লাগবে");

  // The same class can be marked from the + button. Marking again changes the entry, never adds one.
  await page.goto("/");
  await quickAdd(page);
  await sheet(page).getByText("Attendance", { exact: true }).click();
  const inSheet = sheet(page).getByRole("group", { name: "CSE400, session ২" });
  await expect(inSheet.getByRole("button", { name: "Absent" })).toHaveAttribute("aria-pressed", "true");
  await inSheet.getByRole("button", { name: "Leave" }).click();
  await expect(inSheet.getByRole("button", { name: "Leave" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");

  await page.goto("/attendance");
  await page.getByRole("link", { name: /CSE400/ }).click();
  await expect(page.getByRole("heading", { name: "CSE400" })).toBeVisible();
  await expect(page.getByText("১০০%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "আজ, Present, Leave" }).click();
  await sheet(page).getByRole("group", { name: /session ২/ }).getByRole("button", { name: "Leave" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "আজ, Present", exact: true })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV নামান" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toBe(`\uFEFFPlace,Date,Session,Status\r\nCSE400,${today},1,Present\r\n`);

  await page.getByRole("link", { name: "আগের মাস" }).click();
  await expect(page).toHaveURL(new RegExp(`month=(?!${monthOf(today)})`));
  await page.goto("/attendance/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "এই ঠিকানায় কিছু নেই" })).toBeVisible();
});

test("Tasks: যোগ, repeat, শেষ, undo, swipe", async ({ page }) => {
  await quickAdd(page);
  await sheet(page).getByText("Task", { exact: true }).click();
  await sheet(page).getByLabel("কী করতে হবে").fill("Bill দেওয়া");
  await save(page);
  await closed(page);

  const bill = page.getByRole("checkbox", { name: "Bill দেওয়া" });
  await expect(bill).toBeVisible();
  await bill.click();
  await expect(bill).toHaveCount(0);
  await page.getByRole("button", { name: "ফিরিয়ে আনুন" }).click();
  await expect(bill).toBeVisible();

  // Turn it into a daily task with steps.
  await page.getByRole("button", { name: /^Bill দেওয়া/ }).click();
  await sheet(page).getByLabel("বারবার আসবে?").selectOption("daily");
  await sheet(page).getByText("জরুরি", { exact: true }).click();
  await sheet(page).getByRole("button", { name: "ধাপ যোগ করুন" }).click();
  await sheet(page).getByLabel("ধাপ ১", { exact: true }).fill("Meter দেখা");
  await sheet(page).getByLabel("সময়").fill("17:05");
  await save(page);
  await closed(page);
  await expect(page.getByRole("button", { name: /^Bill দেওয়া জরুরি/ })).toContainText("৫:০৫ PM");
  await expect(page.getByRole("button", { name: /^Bill দেওয়া জরুরি/ })).toContainText("ধাপ ০/১");

  // Swipe right to finish. The next day's task takes its place.
  const row = (await page.getByRole("button", { name: /^Bill দেওয়া জরুরি/ }).boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const at = (x: number) => [{ x, y: row.y + row.height / 2 }];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(120) });
  for (const x of [140, 180, 220, 260]) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x) });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByText("আজকের সব কাজ শেষ।")).toBeVisible();
  await expect(page.getByRole("region", { name: "আগামী ৭ দিন" }).getByText("আগামীকাল")).toBeVisible();

  await page.goto("/tasks?view=upcoming");
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await page.goto("/tasks?view=done");
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);

  // A repeating task without a date is refused with a clear message, not lost.
  await quickAdd(page);
  await sheet(page).getByText("Task", { exact: true }).click();
  await sheet(page).getByLabel("কী করতে হবে").fill("তারিখ ছাড়া কাজ");
  await sheet(page).getByText("তারিখ ছাড়া", { exact: true }).click();
  await save(page);
  await closed(page);
  await page.goto("/tasks?view=upcoming");
  await expect(page.getByRole("checkbox")).toHaveCount(2);
});

test("Dashboard-এর card-এর ক্রম মনে থাকে", async ({ page }) => {
  await page.getByRole("button", { name: "Card-এর ক্রম বদলান" }).click();
  await page.getByRole("button", { name: "আজকের কাজ উপরে নিন" }).click();
  await page.getByRole("button", { name: "আজকের কাজ উপরে নিন" }).click();
  await expect(page.getByRole("button", { name: "আজকের কাজ উপরে নিন" })).toBeDisabled();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("আজকের কাজ");
});
