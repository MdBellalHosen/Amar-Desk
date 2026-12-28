import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { addDays, addMonths, friendlyDate, monthOf, todayInDhaka } from "../../src/lib/dates";
import { everythingOnTheServer, MASTER_PASSWORD, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

// Budget (M08), Loans (M09), Calendar (M13), Projects (M15), Expiry (M21) and Face ID (M03).

const today = todayInDhaka();
let problems: string[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const money = async () => {
  await sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, 'Cash', 'cash', 1000000 from private.app_owner");
  await sql("insert into public.categories (user_id, name, kind) select user_id, n, 'expense' from private.app_owner, unnest(array['খাবার', 'যাতায়াত']) n");
};
const save = async (page: Page) => {
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
};

test("Budget: সীমা, ৮০% ও ১০০%-এ সতর্কতা, আর আগের মাস থেকে copy", async ({ page }) => {
  await setUp(page);
  await money();
  const last = addMonths(monthOf(today), -1);
  await page.goto(`/budget?month=${last}`);
  await page.getByRole("button", { name: "খাবার: মাসের সীমা বসান" }).click();
  await sheet(page).getByLabel("এই মাসে সর্বোচ্চ কত টাকা").fill("১০০০");
  await save(page);
  await expect(page.getByRole("button", { name: /খাবার.*০% শেষ, বাকি ৳1,000/ })).toBeVisible();

  await page.goto("/budget");
  await page.getByRole("button", { name: /-এর budget এখানেও বসান$/ }).click();
  await expect(page.getByRole("button", { name: /খাবার.*বাকি ৳1,000/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /এখানেও বসান$/ })).toHaveCount(0);

  const spend = async (amount: string, warning: RegExp) => {
    await page.getByRole("button", { name: "নতুন যোগ করুন" }).click();
    await sheet(page).getByLabel("কত টাকা").fill(amount);
    await sheet(page).getByText("খাবার", { exact: true }).click();
    await sheet(page).getByRole("button", { name: "Save করুন" }).click();
    await expect(page.getByRole("status").filter({ hasText: warning })).toBeVisible();
    await expect(sheet(page)).toHaveCount(0); // it slides away for a moment more
  };
  await spend("500", /^যোগ হয়েছে$/);
  await spend("300", /^খাবার-এর budget: ৮০% শেষ, বাকি ৳200$/);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "খাবার-এর budget: ৮০% শেষ, বাকি ৳200" })).toBeVisible();
  await spend("300", /^খাবার-এর budget: ৳100 বেশি খরচ হয়ে গেছে$/);

  await page.goto("/analytics");
  await expect(page.getByRole("meter", { name: "খাবার budget" })).toHaveAttribute("aria-valuetext", "৳100 বেশি খরচ হয়ে গেছে");

  await page.goto("/budget");
  await page.getByRole("button", { name: /^খাবার/ }).click();
  await sheet(page).getByRole("button", { name: "সীমা তুলে দিন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, তুলে দিন" }).click();
  await expect(page.getByRole("button", { name: "খাবার: মাসের সীমা বসান" })).toBeVisible();
});

test("দেনা-পাওনা: ধার দেওয়া, আংশিক শোধ, আর Money-র সঙ্গে মিল", async ({ page }) => {
  await setUp(page);
  await money();
  await page.goto("/loans");
  await page.getByRole("button", { name: "নতুন ধার লিখুন" }).click();
  await sheet(page).getByLabel("কার কাছে পাব").fill("Rahim");
  await sheet(page).getByLabel("মোট কত টাকা").fill("2000");
  await sheet(page).getByLabel("কোন account থেকে দিয়েছি").selectOption({ label: "Cash" });
  await sheet(page).getByLabel("ফেরত কবে").fill(addDays(today, 3));
  await save(page);
  await expect(page.getByText("মোট পাব").locator("..")).toContainText("৳2,000");

  await page.goto("/");
  await expect(page.getByText("৳8,000", { exact: true })).toBeVisible();
  const upcoming = page.getByRole("region", { name: "আগামী ৭ দিন" });
  await expect(upcoming.getByText("৩ দিন বাকি")).toBeVisible();

  const pay = upcoming.getByRole("button", { name: "Rahim: ফেরত পেয়েছি" });
  await pay.click();
  await sheet(page).getByLabel("কত ফেরত পেলেন").fill("2500");
  await sheet(page).getByRole("button", { name: "শোধ লিখুন" }).click();
  await expect(sheet(page).getByText("বাকি টাকার চেয়ে বেশি লেখা হয়েছে।")).toBeVisible();
  await sheet(page).getByLabel("কত ফেরত পেলেন").fill("500");
  await sheet(page).getByRole("button", { name: "শোধ লিখুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText("৳8,500", { exact: true })).toBeVisible();
  await expect(upcoming.getByText("৳2,000-এর মধ্যে বাকি, ৩ দিন বাকি")).toBeVisible();

  // In Money it is neither income nor expense, and it cannot be changed from there.
  await page.goto("/money");
  await expect(page.getByText("আয়", { exact: true }).locator("..")).toContainText("৳0");
  await expect(page.getByText("ব্যয়", { exact: true }).locator("..")).toContainText("৳0");
  await page.getByRole("button", { name: /দেনা-পাওনায় পেলাম/ }).click();
  await sheet(page).getByRole("link", { name: "দেনা-পাওনা খুলুন" }).click();

  await page.getByRole("button", { name: /^Rahim ৳1,500/ }).click();
  await sheet(page).getByRole("button", { name: "৳500-র শোধ মুছুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(sheet(page).getByText("৳500")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Rahim: ফেরত পেয়েছি" }).click();
  await sheet(page).getByRole("button", { name: "শোধ লিখুন" }).click();
  await expect(page.getByRole("region", { name: "মিটে গেছে" }).getByText("শোধ হয়েছে আজ")).toBeVisible();

  await page.getByRole("button", { name: /^Rahim/ }).click();
  await sheet(page).getByRole("button", { name: "পুরো হিসাব মুছুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(page.getByText("Rahim")).toHaveCount(0);
  expect(await sql("select count(*)::int as n from public.transactions")).toEqual([{ n: 0 }]);
});

test("Project: board-এ কাজ এগোয়, link খোলে, আর Tasks-এও দেখা যায়", async ({ page }) => {
  await setUp(page);
  await page.goto("/projects");
  await page.getByRole("button", { name: "Project যোগ করুন" }).click();
  await sheet(page).getByLabel("নাম").fill("Amar Desk");
  await sheet(page).getByLabel("GitHub link").fill("javascript:alert(1)");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page).getByText(/Link ঠিক করে দিন/)).toBeVisible();
  await sheet(page).getByLabel("GitHub link").fill("github.com/example/amar-desk");
  await save(page);

  await page.getByRole("link", { name: /Amar Desk/ }).click();
  await expect(page.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/example/amar-desk");
  await page.getByRole("button", { name: "কাজ যোগ করুন" }).click();
  await sheet(page).getByLabel("কী করতে হবে").fill("Test লেখা");
  await save(page);

  const column = (name: string) => page.getByRole("region", { name: new RegExp(`^${name}`) });
  await expect(column("Todo").getByText("Test লেখা")).toBeVisible();
  await page.getByRole("button", { name: "Test লেখা: Doing-এ নিন" }).click();
  await expect(column("Doing").getByText("Test লেখা")).toBeVisible();
  await page.getByRole("button", { name: "Test লেখা: Done-এ নিন" }).click();
  await expect(column("Done").getByText("Test লেখা")).toBeVisible();
  await page.getByRole("button", { name: "ফিরিয়ে আনুন" }).click();
  await expect(column("Doing").getByText("Test লেখা")).toBeVisible();
  await expect.poll(() => sql("select started_at is not null as doing, done_at from public.tasks")).toEqual([{ doing: true, done_at: null }]);

  // With a mouse it can be dragged too.
  await column("Doing").getByRole("listitem").filter({ hasText: "Test লেখা" }).dragTo(column("Todo"));
  await expect(column("Todo").getByText("Test লেখা")).toBeVisible();

  await page.goto("/tasks?view=upcoming");
  await expect(page.getByRole("button", { name: /Test লেখা.*Amar Desk/ })).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByRole("link", { name: /Amar Desk ১টা বাকি/ })).toBeVisible();

  await page.getByRole("link", { name: /Amar Desk/ }).click();
  await page.getByRole("button", { name: "Project বদলান" }).click();
  await sheet(page).getByRole("button", { name: "Project মুছুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(page).toHaveURL("/projects");
  expect(await sql("select title, project_id from public.tasks")).toEqual([{ title: "Test লেখা", project_id: null }]);
});

test("মেয়াদ আর Calendar: সব তারিখ এক জায়গায়", async ({ page }) => {
  await setUp(page);
  await money();
  await page.goto("/expiry");
  await page.getByRole("button", { name: "মেয়াদ যোগ করুন" }).click();
  await sheet(page).getByLabel("কিসের মেয়াদ").fill("ollyex.com");
  await sheet(page).getByLabel("শেষ তারিখ").fill(addDays(today, 5));
  await save(page);
  await expect(page.getByRole("region", { name: "৩০ দিনের মধ্যে" }).getByText("৫ দিন বাকি")).toBeVisible();

  await sql(`insert into public.documents (id, user_id, storage_path, mode, category, size, expires_on, file_iv, meta_ciphertext, meta_iv, uploaded_at)
      select d, user_id, user_id || '/' || d, 'locked', 'passport', 10, private.today() + 400, repeat('C', 16), repeat('B', 24), repeat('C', 16), now()
      from private.app_owner, gen_random_uuid() d`);
  await sql("insert into public.tasks (user_id, title, due_on, due_time) select user_id, 'Presentation', private.today(), '15:30' from private.app_owner");
  await sql(`insert into public.bills (user_id, name, amount_minor, cycle, anchor, next_due_on)
      select user_id, 'Internet', 120000, 'weekly', private.today(), private.today() from private.app_owner`);
  await sql("insert into public.attendance_places (user_id, name, weekdays) select user_id, 'CSE400', '{0,1,2,3,4,5,6}' from private.app_owner");
  await page.reload();
  await expect(page.getByRole("region", { name: "পরে" }).getByRole("link", { name: /Locked document.*Passport/ })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "আগামী ৭ দিন" }).getByText("ollyex.com")).toBeVisible();

  await page.getByRole("link", { name: "আগামী ৭ দিন: সব দেখুন" }).click();
  const day = page.getByRole("region", { name: "আজ" });
  await expect(day.getByRole("link")).toHaveText([/Presentation.*৩:৩০ PM/, /CSE400/, /Internet.*৳1,200/]);

  // The bill comes back every week, in the next month too.
  await page.getByRole("link", { name: "পরের মাস" }).click();
  await expect(page.getByRole("link", { name: "আজকের দিনে ফিরুন" })).toBeVisible();
  let later = today;
  while (monthOf(later) === monthOf(today)) later = addDays(later, 7);
  await page.getByRole("button", { name: new RegExp(`^${friendlyDate(later, today)},`) }).click();
  await expect(page.getByRole("link", { name: /Internet/ })).toBeVisible();

  await page.goto("/search");
  await page.getByRole("searchbox").fill("ollyex");
  await expect(page.getByRole("link", { name: /ollyex\.com/ })).toHaveAttribute("href", "/expiry");
});

/** Chromium's own stand-in for a phone with Face ID. */
async function addFaceId(page: Page, prf: boolean): Promise<{ cdp: CDPSession; id: string }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      ctap2Version: "ctap2_1",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: prf,
    },
  });
  return { cdp, id: authenticatorId };
}

const openFaceSettings = async (page: Page) => {
  await page.goto("/vault");
  await unlock(page);
  await page.getByRole("button", { name: "Face ID দিয়ে খোলা" }).click();
  await sheet(page).getByLabel("Master password", { exact: true }).fill(MASTER_PASSWORD);
  await sheet(page).getByRole("button", { name: "এগিয়ে যান" }).click();
};

test("Face ID: চালু করা, খোলা, না মিললে master password, আর বাদ দেওয়া", async ({ page }) => {
  const { cdp, id } = await addFaceId(page, true);
  await setUp(page);
  await openFaceSettings(page);
  await sheet(page).getByRole("button", { name: "Face ID চালু করুন" }).click();
  // Some browsers give the secret at once, others want a second look.
  const again = sheet(page).getByRole("button", { name: "আরেকবার Face ID দিন" });
  const finished = page.getByText("এখন থেকে Face ID দিয়েও vault খুলবে");
  await expect(again.or(finished)).toBeVisible();
  if (await again.isVisible()) await again.click();
  await expect(finished).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);

  await page.reload(); // the open key is gone with the page
  const face = page.getByRole("button", { name: "Face ID বা fingerprint দিয়ে খুলুন" });
  await face.click();
  await expect(page.getByRole("button", { name: "প্রথম password রাখুন" })).toBeVisible();

  // A face that does not match.
  await page.reload();
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId: id, isUserVerified: false });
  await face.click();
  await expect(page.getByText(/Face ID নেওয়া হয়নি/)).toBeVisible();
  await unlock(page);
  await expect(page.getByRole("button", { name: "প্রথম password রাখুন" })).toBeVisible();

  const server = await everythingOnTheServer();
  expect(server).not.toContain(MASTER_PASSWORD);
  expect(await sql("select type, label from public.vault_keys order by type")).toEqual([
    { type: "master", label: null },
    { type: "passkey", label: "iPhone, Safari" },
    { type: "recovery", label: null },
  ]);

  await page.getByRole("button", { name: "Face ID দিয়ে খোলা" }).click();
  await sheet(page).getByRole("button", { name: /Face ID বাদ দিন$/ }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, বাদ দিন" }).click();
  await expect(sheet(page).getByText("iPhone, Safari")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Master password", { exact: true })).toBeVisible();
  await expect(face).toHaveCount(0);
});

test("যে device PRF পারে না, সেখানে কিছু বদলায় না", async ({ page }) => {
  await addFaceId(page, false);
  await setUp(page);
  await openFaceSettings(page);
  await sheet(page).getByRole("button", { name: "Face ID চালু করুন" }).click();
  await expect(sheet(page).getByText(/iOS 18\.4 বা নতুন/)).toBeVisible();
  expect(await sql("select count(*)::int as n from public.vault_keys")).toEqual([{ n: 2 }]);
});
