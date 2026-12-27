import { readFile, writeFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { MASTER_PASSWORD, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

let problems: string[];
let recoveryKey: string;

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
  ({ recoveryKey } = await setUp(page));
});
test.afterEach(() => expect(problems).toEqual([]));

const PDF = Buffer.from("%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n2 0 obj <</Type/Pages/Kids[]/Count 0>> endobj\n%%EOF");

async function fill(page: Page) {
  await sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, 'Cash', 'cash', 500000 from private.app_owner");
  await sql("insert into public.transactions (user_id, account_id, type, amount_minor, occurred_on, note) select user_id, id, 'expense', 12345, current_date, 'চা' from public.accounts");
  await sql("insert into public.notes (user_id, title, body) select user_id, 'Capstone', 'proposal' from private.app_owner");
  await page.goto("/vault");
  await unlock(page);
  await page.getByRole("button", { name: /password রাখুন/ }).click();
  await sheet(page).getByLabel("Site বা app").fill("GitHub");
  await sheet(page).getByLabel("Password", { exact: true }).fill("Zebra!Canoe77");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);

  await page.getByRole("link", { name: "More" }).click();
  await page.getByRole("link", { name: "Documents" }).click();
  for (const [name, category] of [["Rent.pdf", "অন্যান্য"], ["Passport.pdf", "Passport"]]) {
    await page.getByRole("button", { name: "Document রাখুন" }).click();
    await sheet(page).getByLabel("File", { exact: true }).setInputFiles({ name, mimeType: "application/pdf", buffer: PDF });
    await sheet(page).getByLabel("Category").selectOption({ label: category });
    await sheet(page).getByRole("button", { name: "Upload করুন" }).click();
    await expect(sheet(page)).toHaveCount(0);
  }
}

async function makeBackup(page: Page): Promise<Buffer> {
  await page.getByRole("button", { name: "Backup বানান" }).click();
  await expect(page.getByText(/খুলে মিলিয়েও দেখা হয়েছে/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "নামান" }).click();
  expect((await download).suggestedFilename()).toMatch(/^amar-desk-\d{4}-\d{2}-\d{2}\.backup$/);
  return readFile(await (await download).path());
}
const choose = (page: Page, buffer: Buffer) =>
  page.getByLabel(/file বাছুন/).setInputFiles({ name: "my.backup", mimeType: "application/octet-stream", buffer });
const open = async (page: Page, secret: string) => {
  await page.getByRole("textbox", { name: "সেই দিনের master password বা recovery key" }).fill(secret);
  await page.getByRole("button", { name: "খুলে পরীক্ষা করুন" }).click();
};

test("Backup নিয়ে একদম নতুন, খালি database-এ সব ফেরানো যায়", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText(/কোনো backup নেওয়া হয়নি/)).toHaveCount(0); // nothing to save yet
  await fill(page);
  await page.goto("/");
  await page.getByRole("link", { name: /এখন backup নিন/ }).click();
  await unlock(page);
  const file = await makeBackup(page);
  expect(file.includes("GitHub") || file.includes("Capstone") || file.includes("%PDF")).toBe(false);
  await page.goto("/");
  await expect(page.getByText(/কোনো backup নেওয়া হয়নি/)).toHaveCount(0);

  // The old project is gone. A new one, set up again with other passwords in the vault wizard.
  const oldKey = recoveryKey;
  await request.post(`${SUPABASE}/test/reset`);
  await page.context().clearCookies();
  await setUp(page, "another master password 91");
  await page.goto("/backup");
  await expect(page.getByRole("heading", { name: "Backup থেকে ফেরান" })).toBeVisible();

  await choose(page, Buffer.from("just some other file"));
  await expect(page.getByText("এটা Amar Desk-এর backup file নয়।")).toBeVisible();
  const damaged = Buffer.from(file);
  damaged[damaged.length - 20] ^= 1;
  await choose(page, damaged);
  await open(page, MASTER_PASSWORD);
  await expect(page.getByText(/file-এর ভেতরটা নষ্ট/)).toBeVisible();

  await choose(page, file);
  await open(page, "another master password 91"); // the new vault's password is not the backup's
  await expect(page.getByText(/^মেলেনি।/)).toBeVisible();
  await open(page, oldKey);
  await expect(page.getByText(/১টা password, ২টা document/)).toBeVisible();
  await page.getByRole("button", { name: "এই account-এ ফেরান" }).click();

  // The connection breaks after the data and before the files. Trying again only sends the files.
  let cut = true;
  await page.route(`${SUPABASE}/storage/v1/object/upload/**`, (route) => (cut ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "বুঝেছি, ফেরান" }).click();
  await expect(page.getByText(/কিছু file বাকি আছে/)).toBeVisible();
  await sql("update public.documents set created_at = now() - interval '3 days'");
  await page.goto("/documents"); // cleans up old unfinished uploads, but not these
  await page.waitForLoadState("networkidle");
  await page.goto("/backup");
  await expect(page.getByRole("button", { name: /বাকিগুলো বাদ দিন/ })).toBeVisible();
  await choose(page, file);
  await open(page, MASTER_PASSWORD);
  await page.getByRole("button", { name: "এই account-এ ফেরান" }).click();
  cut = false;
  await page.getByRole("button", { name: "বুঝেছি, ফেরান" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("৳4,876.55")).toBeVisible();

  await page.goto("/vault");
  await unlock(page, MASTER_PASSWORD); // the master password from the backup
  await expect(page.getByRole("button", { name: /^GitHub/ })).toBeVisible();
  await page.getByRole("link", { name: "ফিরে যান" }).click();
  await page.getByRole("link", { name: "Documents" }).click();
  await page.getByRole("link", { name: /^Passport/ }).click();
  await expect(page.getByRole("heading", { name: "Passport" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "নামান" }).click();
  expect((await readFile(await (await download).path())).equals(PDF)).toBe(true);
});

test("Data থাকলে restore হয় না, আর file ছাড়া backup-ও নেওয়া যায়", async ({ page }, info) => {
  await fill(page);
  await page.goto("/backup");
  await unlock(page);
  await page.getByLabel(/Document-এর file-ও থাকবে/).uncheck();
  const small = await makeBackup(page);
  await writeFile(info.outputPath("small.backup"), small);
  await choose(page, small);
  await open(page, MASTER_PASSWORD);
  await expect(page.getByText(/১টা password।/)).toBeVisible();
  await expect(page.getByText(/এখানে ফেরানো যাবে না/)).toBeVisible();
  await expect(page.getByRole("button", { name: "এই account-এ ফেরান" })).toHaveCount(0);

  const csv = page.waitForEvent("download");
  await page.getByRole("link", { name: /আয় ও ব্যয়ের CSV/ }).click();
  expect(await readFile(await (await csv).path(), "utf8")).toMatch(/^\uFEFFDate,Type,Amount.*\r\n\d{4}-\d{2}-\d{2},Expense,123\.45,,Cash,চা\r\n$/);
});
