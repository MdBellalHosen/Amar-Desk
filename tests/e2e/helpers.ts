import { type CDPSession, expect, type Page } from "@playwright/test";
import { totp } from "../support/totp.mts";

export const SUPABASE = "http://127.0.0.1:54399";
const EMAIL = "owner@example.com";
export const TEMPORARY = "temporary-password-9f2k";
export const LOGIN_PASSWORD = "river stone lantern 48 Kite";
export const MASTER_PASSWORD = "নীল নৌকা ভাসে রাতের নদীতে 7";

/** Fails the test if the page breaks its own Content Security Policy or throws. */
export function watchForErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (/Content Security Policy|hydrat/i.test(message.text())) problems.push(message.text());
  });
  return problems;
}

export async function login(page: Page, password: string, email = EMAIL) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login করুন" }).click();
}

/** Reads the secret from the authenticator link, the way an authenticator app would. */
export async function addAuthenticator(page: Page) {
  await page.getByRole("button", { name: "QR code দেখান" }).click();
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  const uri = await page.getByRole("link", { name: "Authenticator app খুলুন" }).getAttribute("href");
  const secret = new URL(uri!).searchParams.get("secret")!;
  await page.getByLabel("৬ সংখ্যার code").fill(totp(secret));
  await page.getByRole("button", { name: "Code মেলান" }).click();
  return secret;
}

export async function setUp(page: Page, master = MASTER_PASSWORD) {
  await login(page, TEMPORARY);
  await expect(page.getByRole("heading", { name: "2FA চালু করুন" })).toBeVisible();
  const secret = await addAuthenticator(page);

  await page.getByLabel("নতুন password", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByLabel("আবার লিখুন", { exact: true }).fill(LOGIN_PASSWORD);
  await page.getByRole("button", { name: "Password বসান" }).click();

  await page.getByLabel("Master password", { exact: true }).fill(master);
  await page.getByLabel("আবার লিখুন", { exact: true }).fill(master);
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

export const sheet = (page: Page) => page.getByRole("dialog");

/** Runs SQL behind the app's back: to move time forward, or to act as someone who got into the database. */
export async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  const response = await fetch(`${SUPABASE}/test/sql`, { method: "POST", body: JSON.stringify({ sql: query }) });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T[]>;
}

/** Everything the server side has: every request it got, every table, and the start of every stored file. */
export async function everythingOnTheServer(): Promise<string> {
  const parts = await Promise.all(["log", "dump", "files"].map((name) => fetch(`${SUPABASE}/test/${name}`).then((r) => r.text())));
  return parts.join("\n");
}

export async function unlock(page: Page, password = MASTER_PASSWORD) {
  await page.getByLabel("Master password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Vault খুলুন" }).click();
}

export const SERVICES = "http://127.0.0.1:54398";

/** What the stand-in AI will say, one item for each request the app makes. */
export const script = (replies: object[]) => fetch(`${SERVICES}/test/script`, { method: "POST", body: JSON.stringify(replies) });

type Asked = { body: { messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] } };
export const asked = async () => (await fetch(`${SERVICES}/test/asked`)).json() as Promise<Asked[]>;
export const pushed = async () =>
  (await fetch(`${SERVICES}/test/pushed`)).json() as Promise<{ path: string; body: string }[]>;

/** Chromium's own stand-in for a phone with Face ID. */
export async function addFaceId(page: Page, prf: boolean): Promise<{ cdp: CDPSession; id: string }> {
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
