import { expect, type Page, test } from "@playwright/test";
import { totp } from "../support/totp.mts";

const SUPABASE = "http://127.0.0.1:54399";
const EMAIL = "owner@example.com";
const TEMPORARY = "temporary-password-9f2k";
const LOGIN_PASSWORD = "river stone lantern 48 Kite";
const MASTER_PASSWORD = "নীল নৌকা ভাসে রাতের নদীতে 7";

/** Fails the test if the page breaks its own Content Security Policy or throws. */
function watchForErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (/Content Security Policy|hydrat/i.test(message.text())) problems.push(message.text());
  });
  return problems;
}

async function login(page: Page, password: string, email = EMAIL) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login করুন" }).click();
}

/** Reads the secret from the authenticator link, the way an authenticator app would. */
async function addAuthenticator(page: Page) {
  await page.getByRole("button", { name: "QR code দেখান" }).click();
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  const uri = await page.getByRole("link", { name: "Authenticator app খুলুন" }).getAttribute("href");
  const secret = new URL(uri!).searchParams.get("secret")!;
  await page.getByLabel("৬ সংখ্যার code").fill(totp(secret));
  await page.getByRole("button", { name: "Code মেলান" }).click();
  return secret;
}

async function setUp(page: Page) {
  await login(page, TEMPORARY);
  await expect(page.getByRole("heading", { name: "2FA চালু করুন" })).toBeVisible();
  const secret = await addAuthenticator(page);

  await page.getByLabel("নতুন password", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByLabel("আবার লিখুন", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByRole("button", { name: "Password বসান" }).click();

  await page.getByLabel("Master password", { exact: true }).fill(MASTER_PASSWORD);
  await page.getByLabel("আবার লিখুন", { exact: true }).fill(MASTER_PASSWORD);
  await page.getByRole("button", { name: "Vault-এর key তৈরি করুন" }).click();

  await expect(page.getByTestId("recovery-key").locator("li")).toHaveCount(14);
  const groups = await page.getByTestId("recovery-key").locator("li span:last-child").allTextContents();
  await page.getByRole("button", { name: "লিখে রেখেছি" }).click();
  for (const input of await page.locator("input[data-group]").all()) {
    await input.fill(groups[Number(await input.getAttribute("data-group"))].toLowerCase());
  }
  await page.getByRole("button", { name: "Setup শেষ করুন" }).click();
  await expect(page).toHaveURL("/setup/backup");
  return { secret, recoveryKey: groups.join("-") };
}

test.beforeEach(async ({ request }) => {
  await request.post(`${SUPABASE}/test/reset`);
});

test("login ছাড়া কোনো page খোলে না, register page-ও নেই", async ({ page }) => {
  for (const path of ["/", "/money", "/chat", "/more", "/setup", "/setup/backup", "/verify", "/register"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL("/login");
  }
  await expect(page.getByText(/register|sign ?up/i)).toHaveCount(0);
});

test("ভুল email আর ভুল password-এ একই message", async ({ page }) => {
  const message = page.getByRole("alert").filter({ hasText: "Email বা password মেলেনি।" });
  await login(page, "wrong-password-123");
  await expect(message).toBeVisible();
  await login(page, TEMPORARY, "nobody@example.com");
  await expect(message).toBeVisible();
});

test("প্রথম setup, তারপর logout করে আবার 2FA দিয়ে login", async ({ page, context, request }) => {
  const problems = watchForErrors(page);
  const sent: string[] = [];
  page.on("request", (req) => sent.push(req.url() + (req.postData() ?? "")));

  const { secret, recoveryKey } = await setUp(page);
  expect(recoveryKey).toMatch(/^([0-9A-Z]{4}-){13}[0-9A-Z]{4}$/);

  await page.getByRole("link", { name: "পরে করব" }).click();
  await expect(page.getByRole("heading", { name: "নিরাপত্তা" })).toBeVisible();

  // PRD 6.4: the master password and recovery key never leave the browser.
  const serverLog = JSON.stringify(await (await request.get(`${SUPABASE}/test/log`)).json());
  const database = JSON.stringify(await (await request.get(`${SUPABASE}/test/dump`)).json());
  for (const secretText of [MASTER_PASSWORD, recoveryKey, recoveryKey.slice(0, 9)]) {
    for (const form of [secretText, encodeURIComponent(secretText), JSON.stringify(secretText).slice(1, -1)]) {
      expect(sent.join("\n")).not.toContain(form);
      expect(serverLog).not.toContain(form);
      expect(database).not.toContain(form);
    }
  }
  expect(database).toContain("argon2id");

  // PRD 6.2: page scripts cannot read the session.
  const session = (await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) {
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  }
  expect(await page.evaluate(() => document.cookie + JSON.stringify({ ...localStorage }))).not.toContain("sb-");

  await page.goto("/setup");
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "More" }).click();
  await page.getByRole("button", { name: "Logout করুন" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/");
  await expect(page).toHaveURL("/login");

  await login(page, TEMPORARY);
  await expect(page.getByRole("alert").filter({ hasText: "মেলেনি" })).toBeVisible();

  await login(page, LOGIN_PASSWORD);
  await expect(page).toHaveURL("/verify");
  for (const path of ["/", "/money", "/setup", "/setup/backup"]) {
    await page.goto(path);
    await expect(page, `${path} without 2FA`).toHaveURL("/verify");
  }

  const code = totp(secret);
  await page.getByLabel("৬ সংখ্যার code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "খুলুন" }).click();
  await expect(page.getByText(/Code মেলেনি/)).toBeVisible();

  const banglaCode = totp(secret).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  await page.getByLabel("৬ সংখ্যার code").fill(banglaCode);
  await page.getByRole("button", { name: "খুলুন" }).click();
  await expect(page).toHaveURL("/");
  expect(problems).toEqual([]);
});

test("setup মাঝপথে বন্ধ করলে নিরাপদে আবার শুরু হয়", async ({ page }) => {
  await login(page, TEMPORARY);
  await addAuthenticator(page);
  const password = page.getByLabel("নতুন password", { exact: true });
  const repeat = page.getByLabel("আবার লিখুন", { exact: true });
  const save = page.getByRole("button", { name: "Password বসান" });

  await password.fill("short");
  await repeat.fill("short");
  await save.click();
  await expect(page.getByText("আরও লম্বা বা শক্ত password দিন।")).toBeVisible();

  await password.fill(TEMPORARY);
  await repeat.fill(TEMPORARY);
  await save.click();
  await expect(page.getByText(/temporary password-টাই/)).toBeVisible();

  await password.fill(LOGIN_PASSWORD);
  await repeat.fill(LOGIN_PASSWORD);
  await save.click();
  await expect(page.getByRole("heading", { name: "Master password" })).toBeVisible();

  await page.goto("/");
  await expect(page).toHaveURL("/setup");
  await password.fill(LOGIN_PASSWORD);
  await repeat.fill(LOGIN_PASSWORD);
  await save.click();

  await page.getByLabel("Master password", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByLabel("আবার লিখুন", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByRole("button", { name: "Vault-এর key তৈরি করুন" }).click();
  await expect(page.getByText(/আলাদা হতে হবে/)).toBeVisible();
});

test("app_owner-এ না থাকা user 2FA দিয়েও ঢুকতে পারে না", async ({ page }) => {
  await login(page, TEMPORARY, "stranger@example.com");
  await addAuthenticator(page);
  await expect(page.getByRole("heading", { name: "এই account Admin নয়" })).toBeVisible();
  await page.goto("/money");
  await expect(page).toHaveURL("/setup");
});

test("backup authenticator, theme, menu ও quick add", async ({ page }) => {
  const problems = watchForErrors(page);
  await setUp(page);
  await addAuthenticator(page);
  await expect(page).toHaveURL("/more");
  await expect(page.getByText("Backup authenticator", { exact: true })).toBeVisible();

  await page.getByText("Dark", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  const menu = page.getByRole("navigation", { name: "প্রধান menu" });
  await menu.getByRole("link", { name: "Money" }).click();
  await expect(page.getByRole("heading", { name: "Money" })).toBeVisible();
  await menu.getByRole("button", { name: "নতুন যোগ করুন" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "বন্ধ করুন" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  for (const target of await menu.getByRole("link").or(menu.getByRole("button")).all()) {
    const box = (await target.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  expect(problems).toEqual([]);
});
