import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { addDays, todayInDhaka } from "../../src/lib/dates";
import { pushed, SERVICES, setUp, sheet, sql, SUPABASE, watchForErrors } from "./helpers";

const ece = createRequire(createRequire(__filename).resolve("web-push"))("http_ece");
const today = todayInDhaka();
let problems: string[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  await request.post(`${SERVICES}/test/reset`);
  problems = watchForErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

test("Bill: যোগ, দিয়েছি, ফেরানো, আর Home-এ মনে করানো", async ({ page }) => {
  await setUp(page);
  await sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, 'bKash', 'bkash', 500000 from private.app_owner");
  await sql("insert into public.categories (user_id, name, kind) select user_id, 'Bill', 'expense' from private.app_owner");
  await page.goto("/more");
  await page.getByRole("link", { name: "Bills" }).click();
  await page.getByRole("button", { name: "Bill যোগ করুন" }).click();
  await sheet(page).getByLabel("কিসের bill").fill("Internet");
  await sheet(page).getByLabel("কত টাকা").fill("১২০০");
  await sheet(page).getByLabel("পরের শেষ তারিখ").fill(addDays(today, 1));
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText(/কাল শেষ দিন, প্রতি মাসে/)).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("region", { name: "আগামী ৭ দিন" }).getByText(/Internet/)).toBeVisible();
  await page.getByRole("button", { name: "Internet: দিয়েছি" }).click();
  await sheet(page).getByLabel("কত টাকা দিলেন").fill("1250");
  await sheet(page).getByRole("button", { name: "দেওয়া হয়েছে" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText("৳3,750", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Internet: দিয়েছি" })).toHaveCount(0); // next month now

  await page.getByRole("button", { name: "ফিরিয়ে আনুন" }).click();
  await expect(page.getByText("৳5,000", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Internet: দিয়েছি" })).toBeVisible();

  // The row opens the bill itself.
  await page.goto("/bills");
  await page.getByRole("button", { name: /^Internet ৳1,200/ }).click();
  await sheet(page).getByText("প্রতি বছর").click();
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(page.getByText(/কাল শেষ দিন, প্রতি বছর/)).toBeVisible();
  await page.getByRole("button", { name: /^Internet ৳1,200/ }).click();
  await sheet(page).getByRole("button", { name: "Bill মুছুন" }).click();
  await sheet(page).getByRole("button", { name: "হ্যাঁ, মুছুন" }).click();
  await expect(page.getByRole("button", { name: /Internet/ })).toHaveCount(0);
});

/** This browser cannot reach a real push service, so its side of the agreement is made here, with real keys. */
async function fakePhone(page: Page) {
  const keys = createECDH("prime256v1");
  const auth = randomBytes(16).toString("base64url");
  const endpoint = "https://web.push.apple.com/phone-1";
  const json = { endpoint, keys: { p256dh: keys.generateKeys("base64url"), auth } };
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript((subscription) => {
    const active = () => localStorage.getItem("fake-push") === "on";
    const make = () => ({
      endpoint: subscription.endpoint,
      toJSON: () => subscription,
      unsubscribe: async () => {
        localStorage.removeItem("fake-push");
        return true;
      },
    });
    Object.assign(PushManager.prototype, {
      getSubscription: async () => (active() ? make() : null),
      subscribe: async (options: PushSubscriptionOptionsInit) => {
        if (!options.userVisibleOnly || (options.applicationServerKey as Uint8Array).length !== 65) throw new Error("bad options");
        localStorage.setItem("fake-push", "on");
        return make();
      },
    });
  }, json);
  return (body: string) =>
    JSON.parse(ece.decrypt(Buffer.from(body, "base64"), { version: "aes128gcm", privateKey: keys, authSecret: auth }).toString());
}

/** What the database's cron does (private.schedule_push), with the secret that only the database knows. */
async function cron(request: APIRequestContext, address = "/api/cron") {
  const [{ secret }] = await sql("select secret from private.cron_secret");
  return (await request.post(address, { headers: { authorization: `Bearer ${secret}` } })).json();
}

test("Notification: চালু, পরীক্ষা, সময়মতো reminder, logout-এ বন্ধ", async ({ page, request }) => {
  const open = await fakePhone(page);
  await setUp(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Notification চালু করুন" }).click();
  await page.getByRole("button", { name: "একটা পাঠিয়ে দেখুন" }).click();
  await expect(page.getByText(/পাঠানো হয়েছে/)).toBeVisible();
  expect((await pushed()).map(({ body }) => open(body).body)).toEqual(["Notification কাজ করছে।"]);

  // Nobody else can start the sending.
  for (const token of ["", "x", "0".repeat(64)]) {
    expect((await request.post("/api/cron", { headers: { authorization: `Bearer ${token}` } })).status()).toBe(401);
  }
  expect(await sql("select site_url from public.push_setup")).toEqual([{ site_url: new URL(page.url()).origin }]);

  await sql(`insert into public.tasks (user_id, title, due_on, due_time)
    select user_id, 'ছাতা কেনা', (now() at time zone 'Asia/Dhaka')::date, (now() at time zone 'Asia/Dhaka')::time from private.app_owner`);
  await sql(`insert into public.tasks (user_id, title, due_on, due_time)
    select user_id, 'অনেক পরে', '2099-01-01', '10:00' from private.app_owner`);
  const run = () => cron(request);
  expect(await run()).toEqual({ sent: 1 });
  expect(await run()).toEqual({ sent: 0 });
  expect(open((await pushed()).at(-1)!.body)).toMatchObject({ title: "ছাতা কেনা", url: "/tasks" });

  const morning = () => cron(request, "/api/cron?morning=1");
  expect(await morning()).toEqual({ sent: 1 });
  expect(await morning()).toEqual({ sent: 0 });
  expect(open((await pushed()).at(-1)!.body).body).toBe("১টা কাজ আজ।");

  // The service is down for a minute: the reminder is not lost.
  await sql("delete from public.reminders where source_type = 'task'");
  await fetch(`${SERVICES}/test/push-status`, { method: "POST", body: "503" });
  expect(await run()).toEqual({ sent: 0 });
  await fetch(`${SERVICES}/test/push-status`, { method: "POST", body: "201" });
  expect(await run()).toEqual({ sent: 1 });

  await page.goto("/more");
  await page.getByRole("button", { name: "Logout করুন" }).click();
  await expect(page).toHaveURL("/login");
  expect(await sql("select 1 from public.push_subscriptions")).toEqual([]);
});

test("App মুছে ফেলা ফোন তালিকা থেকে বাদ যায়", async ({ page, request }) => {
  await fakePhone(page);
  await setUp(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Notification চালু করুন" }).click();
  await expect(page.getByRole("button", { name: "একটা পাঠিয়ে দেখুন" })).toBeVisible();
  await sql("insert into public.tasks (user_id, title, due_on) select user_id, 'x', (now() at time zone 'Asia/Dhaka')::date from private.app_owner");
  await fetch(`${SERVICES}/test/push-status`, { method: "POST", body: "410" });
  await cron(request, "/api/cron?morning=1");
  expect(await sql("select 1 from public.push_subscriptions")).toEqual([]);
});

test("Service worker notification দেখায়, আর অচেনা কিছু এলেও চুপ থাকে না", async ({ page }) => {
  await page.context().grantPermissions(["notifications"]);
  await setUp(page);
  await page.goto("/settings");
  const origin = new URL(page.url()).origin;
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  const registered = new Promise<string>((resolve) =>
    devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const found = registrations.find((item) => item.scopeURL.startsWith(origin));
      if (found) resolve(found.registrationId);
    }),
  );
  await devtools.send("ServiceWorker.enable");
  const registrationId = await registered;
  const deliver = (data: string) => devtools.send("ServiceWorker.deliverPushMessage", { origin, registrationId, data });
  // What the service worker really showed. The browser's own list is no use here: a headless browser
  // sometimes drops a notification from it right after showing it.
  type Shown = { title: string; body: string; data: unknown }[];
  const [worker] = page.context().serviceWorkers();
  await worker.evaluate(() => {
    const { registration } = self as unknown as { registration: ServiceWorkerRegistration };
    const show = registration.showNotification.bind(registration);
    const list: Shown = [];
    Object.assign(self, { shown: list });
    registration.showNotification = async (title, options) => {
      await show(title, options);
      list.push({ title, body: options?.body ?? "", data: options?.data });
    };
  });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: Shown }).shown);
  await deliver(JSON.stringify({ title: "Bill: Internet", body: "কাল শেষ দিন।", url: "/bills", tag: "a" }));
  await expect.poll(shown).toEqual([{ title: "Bill: Internet", body: "কাল শেষ দিন।", data: { url: "/bills" } }]);
  await deliver("not json");
  await expect.poll(async () => (await shown()).map(({ title }) => title)).toEqual(["Bill: Internet", "Amar Desk"]);
});
