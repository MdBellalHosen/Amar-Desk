import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const script = fileURLToPath(new URL("../../scripts/make-keys.mjs", import.meta.url));
const example = fileURLToPath(new URL("../../.env.example", import.meta.url));

function run(env: string | null, typed: string) {
  const cwd = mkdtempSync(join(tmpdir(), "keys-"));
  copyFileSync(example, join(cwd, ".env.example"));
  if (env !== null) writeFileSync(join(cwd, ".env.local"), env);
  const go = (input: string) => {
    const { stdout, status } = spawnSync(process.execPath, [script], { cwd, input, encoding: "utf8" });
    const file = readFileSync(join(cwd, ".env.local"), "utf8");
    const value = (name: string) => new RegExp(`^${name}=(.*?)\\r?$`, "m").exec(file)?.[1];
    return { stdout, status, file, value };
  };
  return { first: go(typed), again: () => go("") };
}

it("npm run keys: যা নেই বানায়, যা আছে ছোঁয় না, আর কিছু দেখায় না", () => {
  const { first, again } = run(
    "NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\r\nGROQ_API_KEY=mine\r\nVAPID_SUBJECT=mailto:your-email@example.com\r\nSUPABASE_SECRET_KEY=sb_secret_x",
    "me@mail.test\n",
  );
  expect(first.status).toBe(0);
  expect(first.value("NEXT_PUBLIC_VAPID_PUBLIC_KEY")).toMatch(/^[\w-]{87}$/);
  expect(first.value("VAPID_PRIVATE_KEY")).toMatch(/^[\w-]{43}$/);
  expect(first.value("CRON_SECRET")).toMatch(/^[0-9a-f]{64}$/);
  expect(first.value("VAPID_SUBJECT")).toBe("mailto:me@mail.test");
  expect(first.value("GROQ_API_KEY")).toBe("mine");
  expect(first.value("SUPABASE_SECRET_KEY")).toBe("sb_secret_x");
  for (const name of ["VAPID_PRIVATE_KEY", "CRON_SECRET"]) expect(first.stdout).not.toContain(first.value(name));

  const second = again();
  expect(second.status).toBe(0);
  expect(second.file).toBe(first.file); // new keys would silence every phone that is already signed up
});

it("npm run keys: .env.local না থাকলে বানায়, আর কী বাকি তা বলে", () => {
  const { first } = run(null, "\n");
  expect(first.status).toBe(1);
  expect(first.value("CRON_SECRET")).toHaveLength(64);
  expect(first.value("VAPID_SUBJECT")).toBe("mailto:your-email@example.com");
  expect(first.stdout).toMatch(/✗ VAPID_SUBJECT/);
  expect(first.stdout).toMatch(/✗ SUPABASE_SECRET_KEY: Supabase dashboard/);
});
