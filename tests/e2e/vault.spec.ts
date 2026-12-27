import { expect, type Page, test } from "@playwright/test";
import { everythingOnTheServer, MASTER_PASSWORD, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

let problems: string[];
let sent: string[];
let recoveryKey: string;

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
  sent = [];
  page.on("request", (req) => sent.push(req.url() + (req.postData() ?? "")));
  ({ recoveryKey } = await setUp(page));
  await page.goto("/vault");
});
test.afterEach(() => expect(problems).toEqual([]));

async function addItem(page: Page, item: { site: string; username: string; password: string; url?: string }) {
  await page.getByRole("button", { name: /password রাখুন/ }).click();
  await sheet(page).getByLabel("Site বা app").fill(item.site);
  await sheet(page).getByLabel("Username বা email").fill(item.username);
  await sheet(page).getByLabel("Password", { exact: true }).fill(item.password);
  if (item.url) await sheet(page).getByLabel("ঠিকানা (URL)").fill(item.url);
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
}
const row = (page: Page, site: string) => page.getByRole("button", { name: new RegExp(`^${site}`) });

test("password encrypt হয়ে যায়, server বা network-এ কিছু ফাঁস হয় না", async ({ page }) => {
  await unlock(page, "wrong master password 1");
  await expect(page.getByText("Master password মেলেনি।")).toBeVisible();
  await unlock(page);
  await addItem(page, { site: "GitHub", username: "octo-someone", password: "Zebra!Canoe77", url: "github.com" });
  await addItem(page, { site: "ফেসবুক", username: "me@example.com", password: "Zebra!Canoe77", url: "javascript:alert(1)" });

  await expect(page.getByText("২টা account-এ একই password আছে।")).toBeVisible();

  const server = await everythingOnTheServer();
  for (const secret of ["GitHub", "octo-someone", "Zebra!Canoe77", "ফেসবুক", "github.com", MASTER_PASSWORD]) {
    for (const form of [secret, encodeURIComponent(secret), JSON.stringify(secret).slice(1, -1)]) {
      expect(sent.join("\n"), secret).not.toContain(form);
      expect(server, secret).not.toContain(form);
    }
  }

  // Search happens inside the browser.
  const before = sent.length;
  await page.getByLabel("Vault-এ খুঁজুন").fill("octo git");
  await expect(row(page, "GitHub")).toBeVisible();
  await expect(row(page, "ফেসবুক")).toHaveCount(0);
  expect(sent.length).toBe(before);
  await page.getByLabel("Vault-এ খুঁজুন").fill("");

  await row(page, "GitHub").click();
  await expect(sheet(page).getByText("Zebra!Canoe77")).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "Password দেখুন" }).click();
  await expect(sheet(page).getByText("Zebra!Canoe77")).toBeVisible();
  await expect(sheet(page).getByRole("link", { name: "Site খুলুন" })).toHaveAttribute("href", "https://github.com/");
  await page.keyboard.press("Escape");

  await row(page, "ফেসবুক").click();
  await expect(sheet(page).getByText("javascript:alert(1)")).toBeVisible();
  await expect(sheet(page).getByRole("link"), "only web addresses open").toHaveCount(0);

  // Generate a new one: the warning goes away.
  await sheet(page).getByRole("button", { name: "বদলান" }).click();
  await sheet(page).getByRole("button", { name: "নতুন password বানান" }).click();
  await expect(sheet(page).getByTestId("generated")).toHaveText(/^\S{20}$/);
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText(/একই password আছে/)).toHaveCount(0);

  await row(page, "ফেসবুক").click();
  await sheet(page).getByRole("button", { name: "বদলান" }).click();
  await sheet(page).getByRole("button", { name: "মুছে ফেলুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(row(page, "ফেসবুক")).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel("Master password", { exact: true })).toBeVisible();
  await expect(row(page, "GitHub")).toHaveCount(0);
});

test("৫ মিনিট পর, আর app background-এ গেলে lock হয়", async ({ page }) => {
  await page.clock.install();
  await page.reload();
  const locked = page.getByLabel("Master password", { exact: true });
  const open = page.getByLabel("Vault-এ খুঁজুন");
  const unlockNow = async () => {
    await locked.fill(MASTER_PASSWORD);
    await page.getByRole("button", { name: "Vault খুলুন" }).click();
    await page.clock.runFor(200);
    await expect(open).toBeVisible();
  };

  await unlockNow();
  await page.clock.runFor(4 * 60_000);
  await open.press("a"); // using it starts the 5 minutes again
  await page.clock.runFor(4 * 60_000);
  await expect(open).toBeVisible();
  await page.clock.runFor(61_000 + 5000);
  await expect(locked).toBeVisible();

  await unlockNow();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(locked).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).toBe("[{},{}]");
});

test("Password copy হয়, ৩০ সেকেন্ড পর clipboard খালি হয়", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await unlock(page);
  await addItem(page, { site: "GitHub", username: "octo", password: "Zebra!Canoe77" });
  await page.clock.install();
  await row(page, "GitHub").click();
  await sheet(page).getByRole("button", { name: "Password copy করুন" }).click();
  await expect(page.getByText(/মোছার চেষ্টা হবে/)).toBeVisible();
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  expect(await clipboard()).toBe("Zebra!Canoe77");
  await page.clock.runFor(31_000);
  await expect.poll(clipboard).toBe("");
});

test("Recovery key দিয়ে খোলে, পুরনো master password আর চলে না", async ({ page }) => {
  const NEW = "সকালের চা আর পুরনো বই 42";
  await unlock(page);
  await addItem(page, { site: "GitHub", username: "octo", password: "Zebra!Canoe77" });
  await page.getByRole("button", { name: "Lock", exact: true }).click();

  await page.getByRole("button", { name: "Master password ভুলে গেছি" }).click();
  const recover = async (key: string) => {
    await page.getByLabel("Recovery key").fill(key);
    await page.getByLabel("নতুন master password", { exact: true }).fill(NEW);
    await page.getByLabel("নতুনটা আবার লিখুন", { exact: true }).fill(NEW);
    await page.getByRole("button", { name: "নতুন master password দিয়ে খুলুন" }).click();
  };
  const mistyped = (recoveryKey[0] === "A" ? "B" : "A") + recoveryKey.slice(1);
  await recover(mistyped);
  await expect(page.getByText(/ঠিকমতো লেখা হয়নি/)).toBeVisible();
  await recover(recoveryKey.toLowerCase().replaceAll("-", " "));
  await expect(row(page, "GitHub")).toBeVisible();
  expect(sent.join("\n")).not.toContain(recoveryKey.slice(0, 9));

  await page.reload();
  await unlock(page, MASTER_PASSWORD);
  await expect(page.getByText("Master password মেলেনি।")).toBeVisible();
  await unlock(page, NEW);
  await expect(row(page, "GitHub")).toBeVisible();
});

test("Database-এ কেউ হাত দিলে ধরা পড়ে, আর দুই device একে অন্যের লেখা মোছে না", async ({ page }) => {
  await unlock(page);
  await addItem(page, { site: "GitHub", username: "octo", password: "Zebra!Canoe77" });

  // Another device saved version 2 while this one still shows version 1.
  await row(page, "GitHub").click();
  await sheet(page).getByRole("button", { name: "বদলান" }).click();
  await sql("update public.vault_items set version = 2");
  await sheet(page).getByLabel("Username বা email").fill("octo-2");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page).getByText(/অন্য device-এ বদলে গেছে/)).toBeVisible();

  // The version is authenticated too, so a changed row no longer opens.
  await page.reload();
  await unlock(page);
  await expect(page.getByText(/১টা item খোলা গেল না/)).toBeVisible();
  await expect(row(page, "GitHub")).toHaveCount(0);
});
