import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { everythingOnTheServer, setUp, sheet, sql, SUPABASE, unlock, watchForErrors } from "./helpers";

let problems: string[];
let sent: { method: string; url: string; bytes: number }[];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE}/test/reset`);
  problems = watchForErrors(page);
  sent = [];
  page.on("request", (req) => {
    sent.push({ method: req.method(), url: req.url(), bytes: req.postDataBuffer()?.length ?? 0 });
  });
  await setUp(page);
  await page.goto("/documents");
});
test.afterEach(() => expect(problems).toEqual([]));

/** A real two-page PDF with a black box on each page, made as large as asked with an unused object. */
function makePdf(size: number): Buffer {
  const box = "0 0 0 rg 100 500 400 200 re f";
  const parts = [
    "%PDF-1.4\n",
    "1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n",
    "2 0 obj <</Type/Pages/Kids[3 0 R 4 0 R]/Count 2/MediaBox[0 0 595 842]>> endobj\n",
    "3 0 obj <</Type/Page/Parent 2 0 R/Contents 5 0 R>> endobj\n",
    "4 0 obj <</Type/Page/Parent 2 0 R/Contents 5 0 R>> endobj\n",
    `5 0 obj <</Length ${box.length}>> stream\n${box}\nendstream endobj\n`,
  ].map((text) => Buffer.from(text, "latin1"));
  const used = parts.reduce((sum, part) => sum + part.length, 0);
  const filler = Math.max(0, size - used - 120);
  parts.push(Buffer.from(`6 0 obj <</Length ${filler}>> stream\n`), randomBytes(filler), Buffer.from("\nendstream endobj\n"));
  parts.push(Buffer.from("trailer <</Root 1 0 R/Size 7>>\n%%EOF\n"));
  return Buffer.concat(parts);
}

/** Like a camera photo: soft shapes with some noise, so a PNG of it is large and a JPG is small. */
async function makePhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 2600, height: 1700 });
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(2600, 1700);
    for (let i = 0; i < image.data.length; i += 4) {
      const x = (i / 4) % 2600;
      const y = Math.floor(i / 4 / 2600);
      for (let c = 0; c < 3; c++) image.data[i + c] = 90 + 60 * Math.sin((x + y * c) / 180) + Math.random() * 12;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(base64, "base64");
}

const start = (page: Page) => page.getByRole("button", { name: "Document রাখুন" }).click();
const pick = (page: Page, name: string, buffer: Buffer) =>
  sheet(page).getByLabel("File", { exact: true }).setInputFiles({ name, mimeType: "application/octet-stream", buffer });
const upload = (page: Page) => sheet(page).getByRole("button", { name: "Upload করুন" }).click();

test("১০ MB PDF সরাসরি storage-এ যায়, খোলে, আর হুবহু নামে", async ({ page }) => {
  const pdf = makePdf(10 * 1024 * 1024);
  await start(page);
  await pick(page, "Semester result.pdf", pdf);
  await expect(sheet(page).getByLabel("নাম", { exact: true })).toHaveValue("Semester result");
  await sheet(page).getByLabel("Category").selectOption({ label: "পড়াশোনা" });
  await sheet(page).getByLabel("Folder").fill("EWU");
  await sheet(page).getByLabel("Tag").fill("result, ২০২৬");
  await upload(page);
  await expect(sheet(page)).toHaveCount(0);

  // The whole file went to storage in one request, and only its details went to the app's server.
  const [stored] = (await (await fetch(`${SUPABASE}/test/files`)).json()) as { size: number }[];
  expect(stored.size).toBe(pdf.length);
  const puts = sent.filter((request) => request.method === "PUT").map((request) => request.url);
  expect(puts).toEqual([expect.stringContaining(`${SUPABASE}/storage/v1/object/upload/sign/`)]);
  const toApp = sent.filter((request) => request.url.startsWith("http://localhost:3100"));
  expect(Math.max(...toApp.map((request) => request.bytes))).toBeLessThan(10_000);

  await page.getByLabel("Document খুঁজুন").fill("২০২৬ ewu");
  await page.getByRole("link", { name: /Semester result/ }).click();
  await expect(page.getByRole("heading", { name: "Semester result" })).toBeVisible();
  const first = page.getByRole("img", { name: "Page ১, মোট ২" });
  await expect(first).toBeVisible();
  await expect
    .poll(() =>
      first.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
        if (!canvas.width) return "empty";
        const context = canvas.getContext("2d")!;
        const at = (x: number, y: number) => context.getImageData(canvas.width * x, canvas.height * y, 1, 1).data[0];
        return `${at(0.5, 0.3)},${at(0.5, 0.9)}`; // inside the black box, and on white paper
      }),
    )
    .toBe("0,255");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "নামান" }).click();
  expect((await download).suggestedFilename()).toBe("Semester result.pdf");
  expect((await readFile(await (await download).path())).equals(pdf)).toBe(true);
});

test("NID নিজে থেকেই Locked, আর server কিছুই বোঝে না", async ({ page }) => {
  const photo = await makePhoto(page);
  await start(page);
  await pick(page, "আমার NID.png", photo);
  await expect(sheet(page).getByText(/থেকে কমে/)).toBeVisible();
  await expect(sheet(page).getByRole("radio", { name: "Normal" })).toBeChecked();
  await sheet(page).getByLabel("Category").selectOption({ label: "NID" });
  await expect(sheet(page).getByRole("radio", { name: "Locked" })).toBeChecked();
  await sheet(page).getByLabel("Tag").fill("গোপন-tag");
  await upload(page);

  // The vault is closed: it asks, and then nothing has to be typed or picked again.
  await expect(sheet(page).getByText(/আবার বাছতে হবে না/)).toBeVisible();
  await unlock(page);
  await expect(sheet(page).getByLabel("নাম", { exact: true })).toHaveValue("আমার NID");
  await upload(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /আমার NID/ })).toBeVisible();

  const server = await everythingOnTheServer();
  for (const secret of ["আমার NID", "গোপন-tag", "image/"]) expect(server, secret).not.toContain(secret);
  const [file] = (await (await fetch(`${SUPABASE}/test/files`)).json()) as { size: number; base64: string }[];
  const stored = Buffer.from(file.base64, "base64");
  expect(stored.subarray(0, 3).toString("hex"), "not a JPG").not.toBe("ffd8ff");
  expect(file.size).toBeLessThan(photo.length);

  await page.getByRole("link", { name: /আমার NID/ }).click();
  const image = page.getByRole("img", { name: "আমার NID" });
  await expect(image).toBeVisible();
  expect(await image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([2200, 1438]);

  // Rename while open. Then lock: picture and name are gone.
  await page.getByRole("button", { name: "বদলান" }).click();
  await sheet(page).getByLabel("নাম", { exact: true }).fill("NID সামনের দিক");
  await sheet(page).getByLabel("মেয়াদ শেষ").fill("2020-01-01");
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(page.getByRole("heading", { name: "NID সামনের দিক" })).toBeVisible();
  await expect(page.getByText(/মেয়াদ শেষ হয়েছে/)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("heading", { name: "Locked document" })).toBeVisible();
  await expect(page.getByText("NID সামনের দিক")).toHaveCount(0);
  expect(await everythingOnTheServer()).not.toContain("সামনের দিক");

  await page.goto("/documents");
  await expect(page.getByRole("link", { name: /Locked document/ })).toContainText("NID");
});

test("Trash: ফেরানো যায়, ৩০ দিন পর file সহ মুছে যায়", async ({ page }) => {
  await start(page);
  await pick(page, "note.pdf", makePdf(2000));
  await upload(page);
  await expect(sheet(page)).toHaveCount(0);
  const document = page.getByRole("link", { name: /^note/ });
  const files = async () => ((await (await fetch(`${SUPABASE}/test/files`)).json()) as unknown[]).length;

  await document.click();
  await page.getByRole("button", { name: "Trash-এ দিন" }).click();
  await expect(page).toHaveURL("/documents");
  await expect(document).toHaveCount(0);
  await page.getByRole("button", { name: "ফিরিয়ে আনুন" }).click();
  await expect(document).toBeVisible();

  await document.click();
  await page.getByRole("button", { name: "Trash-এ দিন" }).click();
  await page.getByRole("link", { name: "Trash (1)" }).click();
  await expect(page.getByText(/আর ৩০ দিন থাকবে/)).toBeVisible();
  expect(await files()).toBe(1);

  await sql("update public.documents set deleted_at = now() - interval '29 days'");
  await page.goto("/documents");
  await page.waitForLoadState("networkidle");
  expect(await files()).toBe(1);
  await sql("update public.documents set deleted_at = now() - interval '31 days'");
  await page.reload();
  await expect.poll(files).toBe(0);
  await expect.poll(async () => (await sql("select 1 from public.documents")).length).toBe(0); // the row goes last
});

test("ভুল ধরনের বা বেশি বড় file নেয় না, আর মাঝপথে থামা upload দেখায় না", async ({ page }) => {
  await start(page);
  await pick(page, "virus.pdf", Buffer.from("MZ\x90\x00 this is not a pdf"));
  await expect(sheet(page).getByText(/শুধু PDF, JPG/)).toBeVisible();
  await pick(page, "big.pdf", makePdf(20 * 1024 * 1024 + 5000));
  await expect(sheet(page).getByText(/২০ MB-র বেশি/)).toBeVisible();

  await page.route(`${SUPABASE}/storage/v1/object/upload/**`, (route) => route.abort());
  await pick(page, "cut.pdf", makePdf(5000));
  await upload(page);
  await expect(sheet(page).getByText(/মাঝপথে থেমে গেছে/)).toBeVisible();
  await page.goto("/documents");
  await expect(page.getByText(/এখনো কিছু নেই/)).toBeVisible();
  await sql("update public.documents set created_at = now() - interval '2 days'");
  await page.reload();
  await expect.poll(async () => (await sql("select 1 from public.documents")).length).toBe(0);
});

test("খরচের সঙ্গে receipt-এর ছবি", async ({ page }) => {
  await sql("insert into public.accounts (user_id, name, type, opening_minor) select user_id, 'Cash', 'cash', 100000 from private.app_owner");
  const photo = await makePhoto(page);
  await page.goto("/money");
  await page.getByRole("button", { name: "নতুন যোগ করুন" }).click();
  await sheet(page).getByLabel("কত টাকা").fill("120");
  await sheet(page).getByLabel("Receipt-এর ছবি দিন").setInputFiles({ name: "memo.png", mimeType: "image/png", buffer: photo });
  await sheet(page).getByRole("button", { name: "Save করুন" }).click();
  await expect(sheet(page)).toHaveCount(0);

  await page.getByRole("button", { name: /ব্যয়.*Receipt আছে/ }).click();
  await sheet(page).getByRole("link", { name: "Receipt দেখুন" }).click();
  await expect(page.getByRole("heading", { name: /^Receipt 20/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Receipt 20/ })).toBeVisible();
});
