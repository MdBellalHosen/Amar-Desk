import { expect, type Page, test } from "@playwright/test";
import { addDays, friendlyDate, todayInDhaka } from "../../src/lib/dates";
import { everythingOnTheServer, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

// Goals (M11), Habits (M16), Journal (M17), Contacts (M18), Bookmarks (M19) and Learning (M20).

const today = todayInDhaka();
let problems: string[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const save = async (page: Page, name = "Save করুন") => {
  await sheet(page).getByRole("button", { name }).click();
  await expect(sheet(page)).toHaveCount(0);
};

test("Goals: টাকা আর সংখ্যা, যোগ, ফেরানো, মাসে কত লাগবে", async ({ page }) => {
  await setUp(page);
  await page.goto("/goals");
  await page.getByRole("button", { name: "লক্ষ্য যোগ করুন" }).click();
  await sheet(page).getByLabel("লক্ষ্যটা কী").fill("নতুন laptop");
  await sheet(page).getByLabel("মোট কত টাকা").fill("80000");
  await sheet(page).getByLabel("এখন পর্যন্ত").fill("২০,০০০");
  await sheet(page).getByLabel("শেষ তারিখ").fill(addDays(today, 183));
  await save(page);
  await expect(page.getByText("৳20,000 / ৳80,000")).toBeVisible();
  await expect(page.getByText(/আর ৳60,000 বাকি, মাসে ৳10,000 লাগবে/)).toBeVisible();

  await page.getByRole("button", { name: "নতুন laptop: যোগ করুন" }).click();
  await sheet(page).getByLabel("কত টাকা জমল").fill("5000");
  await save(page, "যোগ করুন");
  await expect(page.getByText("৳25,000 / ৳80,000")).toBeVisible();
  await page.getByRole("button", { name: "ফিরিয়ে আনুন" }).click();
  await expect(page.getByText("৳20,000 / ৳80,000")).toBeVisible();

  await page.getByRole("button", { name: "লক্ষ্য যোগ করুন" }).click();
  await sheet(page).getByText("সংখ্যায় মাপা").click();
  await sheet(page).getByLabel("লক্ষ্যটা কী").fill("বই পড়া");
  await sheet(page).getByLabel("মোট কত").fill("2.5");
  await sheet(page).getByLabel("একক").fill("বই");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page).getByText(/পূর্ণ সংখ্যায় লিখুন/)).toBeVisible();
  await sheet(page).getByLabel("মোট কত").fill("1");
  await save(page);
  await page.getByRole("button", { name: "বই পড়া: যোগ করুন" }).click();
  await sheet(page).getByLabel("কত বই হলো").fill("1");
  await save(page, "যোগ করুন");
  await expect(page.getByText("লক্ষ্য পূরণ হয়েছে")).toBeVisible();
  await page.getByRole("button", { name: /^বই পড়া/ }).click();
  await sheet(page).getByRole("button", { name: "লক্ষ্য মুছুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(page.getByText("বই পড়া")).toHaveCount(0);
});

test("Habits: টিক, streak, Home থেকে, আর heatmap", async ({ page }) => {
  await setUp(page);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "আজকের habit" })).toHaveCount(0); // nothing until there is one
  await page.goto("/habits");
  await page.getByRole("button", { name: "Habit যোগ করুন" }).click();
  await sheet(page).getByLabel("কোন অভ্যাস").fill("হাঁটা");
  await save(page);
  await page.getByRole("button", { name: "Habit যোগ করুন" }).click();
  await sheet(page).getByLabel("কোন অভ্যাস").fill("Gym");
  await sheet(page).getByText("সপ্তাহে কয়েকবার").click();
  await sheet(page).getByLabel("সপ্তাহে কতবার").fill("9");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page).getByText("সপ্তাহে ১ থেকে ৭ বার দেওয়া যায়।")).toBeVisible();
  await sheet(page).getByLabel("সপ্তাহে কতবার").fill("১");
  await save(page);

  for (const days of [-2, -1]) await page.getByRole("checkbox", { name: `হাঁটা, ${friendlyDate(addDays(today, days), today)}` }).click();
  await expect(page.getByText("টানা ২ দিন, সেরা ২ দিন")).toBeVisible();

  await page.goto("/");
  const home = page.getByRole("region", { name: "আজকের habit" });
  await home.getByRole("checkbox", { name: "হাঁটা" }).click();
  await expect(home.getByText("টানা ৩ দিন, সেরা ৩ দিন")).toBeVisible();
  await home.getByRole("checkbox", { name: "Gym" }).click();
  await expect(home.getByText("এই সপ্তাহে ১/১, টানা ১ সপ্তাহ, সেরা ১ সপ্তাহ")).toBeVisible();

  await page.goto("/analytics");
  const chart = page.getByRole("region", { name: "Habit কতটা নিয়মিত" });
  await expect(chart.getByText("২টার মধ্যে ২টা হয়েছে")).toBeVisible();
  await chart.locator(`[data-date="${addDays(today, -1)}"]`).click();
  await expect(chart.getByText("২টার মধ্যে ১টা হয়েছে")).toBeVisible();
  await chart.getByText("Gym", { exact: true }).click();
  await expect(chart.getByText("কিছু হয়নি")).toBeVisible();

  await page.goto("/habits");
  await page.getByRole("checkbox", { name: `হাঁটা, ${friendlyDate(addDays(today, -1), today)}` }).click(); // taken back
  await expect(page.getByText("টানা ১ দিন, সেরা ১ দিন")).toBeVisible();
  await page.getByRole("button", { name: /^Gym/ }).click();
  await sheet(page).getByRole("button", { name: "তুলে রাখুন" }).click();
  await expect(page.getByRole("region", { name: "তুলে রাখা" }).getByText("Gym")).toBeVisible();
});

test("Journal: browser-এ encrypt হয়, vault বন্ধ থাকলে কিছু দেখায় না, আর lock হলেও লেখা হারায় না", async ({ page }) => {
  await setUp(page);
  await page.goto("/journal");
  await expect(page.getByRole("link", { name: "আজকের কথা লিখুন" })).toHaveCount(0);
  await unlock(page);
  await page.getByRole("link", { name: "আজকের কথা লিখুন" }).click();
  const area = page.getByRole("textbox", { name: "আজকের লেখা" });
  await area.fill("সকালে নদীর ধারে হাঁটলাম।");
  await expect(page.getByText("Save হয়েছে")).toBeVisible();
  await area.fill("সকালে নদীর ধারে হাঁটলাম। বিকেলে বৃষ্টি।");

  // The app goes to the background before the pause is over: saved at once, and then locked.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByLabel("Master password", { exact: true })).toBeVisible();
  await expect(page.getByText("নদীর ধারে")).toHaveCount(0);
  await expect.poll(async () => (await sql<{ version: number }>("select version from public.journal_entries"))[0].version).toBe(2);
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }));
  await unlock(page);
  await expect(area).toHaveValue("সকালে নদীর ধারে হাঁটলাম। বিকেলে বৃষ্টি।");
  await area.fill("সকালে নদীর ধারে হাঁটলাম। রাতে তারা।"); // writing goes on from the newest version
  await expect(page.getByText("Save হয়েছে")).toBeVisible();

  await page.getByRole("link", { name: "ফিরে যান" }).click();
  await expect(page.getByRole("link", { name: /আজ.*রাতে তারা/ })).toBeVisible();

  // Search finds it, but only inside this browser.
  await page.getByRole("link", { name: "ফিরে যান" }).click();
  await page.getByRole("link", { name: "খুঁজুন" }).click();
  await page.getByRole("searchbox").fill("তারা");
  await expect(page.getByRole("link", { name: /আজ.*রাতে তারা/ })).toBeVisible();

  const server = await everythingOnTheServer();
  for (const secret of ["নদীর", "বৃষ্টি", "রাতে"]) expect(server).not.toContain(secret);

  await page.getByRole("link", { name: /আজ.*রাতে তারা/ }).click();
  await page.getByRole("button", { name: "এই দিনের লেখা মুছুন" }).click();
  await page.getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(page.getByText("এই মাসে কিছু লেখা হয়নি।")).toBeVisible();
  expect(await sql("select 1 from public.journal_entries")).toEqual([]);
  await page.goto(`/journal/${addDays(today, 1)}`);
  await expect(page.getByRole("textbox", { name: "আজকের লেখা" })).toHaveCount(0); // tomorrow is not written yet
});

test("Contacts: জন্মদিন, call, আর Calendar-এ", async ({ page }) => {
  await setUp(page);
  await page.goto("/contacts");
  await page.getByRole("button", { name: "Contact যোগ করুন" }).click();
  await sheet(page).getByLabel("নাম").fill("Rahim");
  await sheet(page).getByLabel("ফোন").fill("+৮৮০ 1700-000000");
  await sheet(page).getByLabel("সম্পর্ক").fill("বন্ধু");
  await sheet(page).getByLabel("তারিখ").fill("31");
  await sheet(page).getByLabel("মাস").selectOption("2");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page).getByText("এই তারিখটা ওই মাসে নেই।")).toBeVisible();
  const birthday = addDays(today, 2);
  await sheet(page).getByLabel("তারিখ").fill(String(Number(birthday.slice(8))));
  await sheet(page).getByLabel("মাস").selectOption(String(Number(birthday.slice(5, 7))));
  await save(page);
  await expect(page.getByText("বন্ধু, ২ দিন পরে জন্মদিন")).toBeVisible();
  await expect(page.getByRole("link", { name: "Rahim-কে call করুন" })).toHaveAttribute("href", "tel:+8801700000000");

  await page.goto("/");
  await expect(page.getByRole("region", { name: "আগামী ৭ দিন" }).getByText("Rahim")).toBeVisible();
  await page.goto(`/calendar?month=${birthday.slice(0, 7)}`);
  await page.getByRole("button", { name: new RegExp(`^${friendlyDate(birthday, today)}, ১টা`) }).click();
  await expect(page.getByRole("link", { name: /Rahim জন্মদিন/ })).toBeVisible();

  await page.goto("/contacts");
  await page.getByRole("searchbox").fill("1700");
  await expect(page.getByRole("button", { name: /^Rahim/ })).toBeVisible();
  await page.getByRole("searchbox").fill("কেউ না");
  await expect(page.getByText("মেলেনি।")).toBeVisible();
});

test("Bookmarks: শিরোনাম নিজে আসে, পড়া শেষ, tag, আর একই link দুইবার নয়", async ({ page }) => {
  await setUp(page);
  await page.goto("/bookmarks");
  const add = async (url: string, tags = "") => {
    await expect(sheet(page)).toHaveCount(0); // the last one slides away for a moment
    await page.getByRole("button", { name: "Link রাখুন" }).click();
    await sheet(page).getByLabel("Link").fill(url);
    await sheet(page).getByLabel("Tag").fill(tags);
    await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  };
  await add("article.example/rls", "postgres, পড়া");
  const link = page.getByRole("link", { name: /^PostgreSQL & RLS সহজ ভাষায়/ });
  await expect(link).toHaveAttribute("href", "https://article.example/rls");
  await expect(link).toHaveAttribute("rel", "noreferrer");

  await add("http://127.0.0.1:54399/test/dump"); // the server does not look inside its own network
  await expect(page.getByText(/শিরোনাম পাওয়া যায়নি/)).toBeVisible();
  await expect(page.getByRole("link", { name: /^127\.0\.0\.1/ })).toBeVisible();
  await add("https://article.example/rls");
  await expect(sheet(page).getByText("এই link আগে থেকেই আছে।")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);

  await page.getByText("#postgres", { exact: true }).click();
  await expect(page.getByRole("link", { name: /^127\.0\.0\.1/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: /^PostgreSQL.*পড়া হয়েছে$/ }).click();
  await expect(link).toHaveCount(0);
  await page.getByRole("link", { name: "পড়া শেষ" }).click();
  await expect(link).toBeVisible();

  await page.goto("/search");
  await page.getByRole("searchbox").fill("rls");
  await expect(page.getByRole("link", { name: /PostgreSQL & RLS/ })).toHaveAttribute("target", "_blank");
});

test("Learning: পড়া লেখা, অগ্রগতি, সময়, আর মোছা", async ({ page }) => {
  await setUp(page);
  await page.goto("/learning");
  await page.getByRole("button", { name: "Course যোগ করুন" }).click();
  await sheet(page).getByLabel("কী শিখছেন").fill("Statistics");
  await sheet(page).getByLabel("মোট lesson").fill("4");
  await sheet(page).getByLabel("আগে শেষ করা").fill("1");
  await save(page);
  await expect(page.getByText("৪টার মধ্যে ১টা lesson")).toBeVisible();

  const study = async (minutes: string, lessons: string) => {
    await page.getByRole("button", { name: "Statistics: পড়া লিখুন" }).click();
    await sheet(page).getByLabel("কত মিনিট").fill(minutes);
    await sheet(page).getByLabel("কয়টা lesson শেষ").fill(lessons);
    await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  };
  await study("", "");
  await expect(sheet(page).getByText(/একটা অন্তত লিখুন/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await study("75", "2");
  await expect(page.getByText("৪টার মধ্যে ৩টা lesson, ১ ঘণ্টা ১৫ মিনিট")).toBeVisible();
  await expect(page.getByText("এই সপ্তাহে পড়েছেন").locator("..")).toContainText("১ ঘণ্টা ১৫ মিনিট");
  await study("10", "2");
  await expect(sheet(page).getByText("Course-এ এতগুলো lesson বাকি নেই।")).toBeVisible();
  await sheet(page).getByLabel("কয়টা lesson শেষ").fill("1");
  await save(page);
  await expect(page.getByText(/^শেষ হয়েছে, ৪টার মধ্যে ৪টা lesson/)).toBeVisible();

  await page.getByRole("button", { name: /^Statistics/ }).click();
  await sheet(page).getByRole("button", { name: /১০ মিনিট, ১টা lesson: মুছুন$/ }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(sheet(page).getByText("১০ মিনিট, ১টা lesson")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Statistics: পড়া লিখুন" })).toBeVisible();
});
