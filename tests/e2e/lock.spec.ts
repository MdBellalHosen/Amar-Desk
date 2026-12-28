import { expect, type Page, test } from "@playwright/test";
import { addFaceId, login, LOGIN_PASSWORD, setUp, sql, SUPABASE, watchForErrors } from "./helpers";
import { totp } from "../support/totp.mts";

let problems: string[];
test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

/** Going to another app, or coming back `seconds` later. The page itself keeps running, as on a phone. */
async function show(page: Page, state: "hidden" | "visible", seconds = 5) {
  await page.evaluate(
    ([value, later]) => {
      const now = Date.now();
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      if (value === "visible") Date.now = () => now + Number(later) * 1000;
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    },
    [state, seconds] as const,
  );
}
const covered = (page: Page) => page.evaluate(() => document.documentElement.hasAttribute("data-covered"));

test("Face ID lock: চালু, বের হলে বন্ধ, মুখ দিলে আগের জায়গায়, না মিললে password", async ({ page }) => {
  const phone = await addFaceId(page, false);
  const face = (isUserVerified: boolean) => phone.cdp.send("WebAuthn.setUserVerified", { authenticatorId: phone.id, isUserVerified });
  const { secret } = await setUp(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Face ID lock চালু করুন" }).click();
  await expect(page.getByText(/Face ID বা fingerprint লাগে/)).toBeVisible();
  await page.reload(); // turning it on does not close it
  await expect(page).toHaveURL("/settings");

  // A quick look at another app: covered meanwhile, and open again without a face.
  await show(page, "hidden");
  expect(await covered(page)).toBe(true);
  const opened = page.waitForResponse("**/api/open");
  await show(page, "visible");
  expect(await covered(page)).toBe(false);
  expect((await opened).status()).toBe(204);

  // A note is still saved when the app is left in the middle of a word.
  await page.goto("/notes");
  await page.getByRole("link", { name: "নতুন note" }).click();
  await page.getByLabel("লেখা", { exact: true }).fill("বের হওয়ার আগে লেখা");
  await show(page, "hidden");
  await expect.poll(async () => (await sql("select body from notes"))[0]).toEqual({ body: "বের হওয়ার আগে লেখা" });
  await show(page, "visible");
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();

  // Away for more than a minute. Nobody's face matches, so nothing opens: no page, no action, no AI.
  await face(false);
  await show(page, "hidden");
  await show(page, "visible", 61);
  await expect(page).toHaveURL("/lock?to=%2Ftasks");
  await expect(page.getByRole("heading", { name: "Amar Desk lock করা" })).toBeVisible();
  await page.getByRole("button", { name: "Face ID দিয়ে খুলুন" }).click();
  await expect(page.getByText("Face ID নেওয়া হয়নি। আবার চাপুন।")).toBeVisible();
  for (const path of ["/", "/vault", "/settings", "/backup"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/lock/);
  }
  await page.context().clearCookies({ name: "app-open" }); // what five minutes do
  expect(await page.evaluate(() => fetch("/api/chat", { method: "POST", body: "{}" }).then((r) => r.url))).toMatch(/\/lock/);

  // The right face opens it by itself, and where the Admin was going.
  await face(true);
  await page.goto("/bills");
  await expect(page).toHaveURL("/bills");
  await expect(page.getByRole("heading", { name: "Bills" })).toBeVisible();

  // Started again from the Home Screen: a new page asks at once, however quick it is.
  await face(false);
  await show(page, "hidden");
  await page.goto("/");
  await expect(page).toHaveURL("/lock");

  // The way out when Face ID does not work: password and 2FA open everything. The lock stays on.
  await page.getByRole("button", { name: "Password দিয়ে ঢুকুন" }).click();
  await expect(page).toHaveURL("/login");
  await login(page, LOGIN_PASSWORD);
  await page.getByLabel("৬ সংখ্যার code").fill(totp(secret));
  await page.getByRole("button", { name: "খুলুন" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/settings");
  await page.getByRole("button", { name: "এই device-এ বন্ধ করুন" }).click();
  await expect(page.getByRole("button", { name: "Face ID lock চালু করুন" })).toBeVisible();
  await page.context().clearCookies({ name: "app-open" });
  await page.goto("/tasks");
  await expect(page).toHaveURL("/tasks");
});
