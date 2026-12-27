import { expect, test } from "@playwright/test";

test("iPhone-এ install করার সব কিছু আছে", async ({ page, request }) => {
  await page.goto("/login");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "Amar Desk", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"], icon.src).toBe("image/png");
  }
  const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect((await request.get(appleIcon!)).ok()).toBe(true);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
});

test("offline-এ app খোলে, আর কোনো page বা data cache হয় না", async ({ page, context }) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForLoadState("networkidle");

  const saved = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const key of await (await caches.open(name)).keys()) urls.push(new URL(key.url).pathname);
    }
    return urls;
  });
  expect(saved).toContain("/offline.html");
  for (const path of saved) expect(path).toMatch(/^\/(_next\/static\/|icons\/|offline\.html$)/);

  await context.setOffline(true);
  await expect(page.getByText(/Internet নেই/)).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Internet নেই" })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("link", { name: "আবার চেষ্টা করুন" }).click();
  await expect(page.getByRole("button", { name: "Login করুন" })).toBeVisible();
});

test("প্রতিটি page-এ কড়া security header আর নতুন nonce", async ({ request }) => {
  const read = async () => (await request.get("/login")).headers();
  const [first, second] = [await read(), await read()];
  expect(first["content-security-policy"]).toContain("default-src 'self'");
  expect(first["content-security-policy"]).not.toBe(second["content-security-policy"]);
  expect(first["cache-control"]).toContain("no-store");
  expect(first["x-content-type-options"]).toBe("nosniff");
  expect(first["x-powered-by"]).toBeUndefined();
});
