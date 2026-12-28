import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it as test } from "vitest";

const it = test.skipIf(process.platform === "win32"); // the stand-in for the Supabase CLI is a shell script
const script = fileURLToPath(new URL("../../scripts/make-keys.mjs", import.meta.url));
const example = fileURLToPath(new URL("../../.env.example", import.meta.url));

/** `docker`: what "npx supabase status -o env" would print. Left out: Supabase is not running. */
function run(env: string | null, typed: string, docker = "", online?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "keys-"));
  copyFileSync(example, join(cwd, ".env.example"));
  if (env !== null) writeFileSync(join(cwd, ".env.local"), env);
  if (online) writeFileSync(join(cwd, ".env.online"), online);
  const target = online === undefined ? ".env.local" : ".env.online";
  mkdirSync(join(cwd, "bin"));
  writeFileSync(join(cwd, "bin/npx"), `#!/bin/sh\ncat <<'END'\n${docker}\nEND\n`);
  chmodSync(join(cwd, "bin/npx"), 0o755);
  const go = (input: string) => {
    const PATH = `${join(cwd, "bin")}:${process.env.PATH}`;
    const { stdout, status } = spawnSync(process.execPath, [script, ...(online === undefined ? [] : ["--online"])], { cwd, input, encoding: "utf8", env: { ...process.env, PATH } });
    const file = readFileSync(join(cwd, target), "utf8");
    const value = (name: string) => new RegExp(`^${name}=(.*?)\\r?$`, "m").exec(file)?.[1];
    return { stdout, status, file, value };
  };
  return { first: go(typed), again: () => go("") };
}

it("npm run keys: যা নেই বানায়, যা আছে ছোঁয় না, আর কিছু দেখায় না", () => {
  const { first, again } = run(
    "NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\r\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_x\r\nGROQ_API_KEY=mine\r\nVAPID_SUBJECT=mailto:your-email@example.com\r\nSUPABASE_SECRET_KEY=sb_secret_x",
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
  expect(first.stdout).toMatch(/✗ Supabase-এর ঠিকানা ও Publishable key: পাওয়া যায়নি/);
  expect(first.stdout).toMatch(/✗ SUPABASE_SECRET_KEY/);
});

const DOCKER = ['API_URL="http://127.0.0.1:54321"', 'PUBLISHABLE_KEY="sb_publishable_local-1"', 'SECRET_KEY="sb_secret_local-1"', 'JWT_SECRET="x"'].join("\n");

it("npm run keys: Docker চালু থাকলে Supabase-এর ঠিকানা ও দুই key নিজে নেয়", () => {
  const { first } = run("NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=এখানে_publishable_key\n", "me@mail.test\n", DOCKER);
  expect(first.status).toBe(0);
  expect(first.value("NEXT_PUBLIC_SUPABASE_URL")).toBe("http://127.0.0.1:54321");
  expect(first.value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")).toBe("sb_publishable_local-1");
  expect(first.value("SUPABASE_SECRET_KEY")).toBe("sb_secret_local-1");
  expect(run(null, "me@mail.test\n", DOCKER).first.status).toBe(0); // nothing prepared by hand
});

it("npm run keys: আসল project-এর ঠিকানায় Docker-এর key বসায় না", () => {
  const { first } = run("NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\n", "me@mail.test\n", DOCKER);
  expect(first.status).toBe(1);
  expect(first.file).not.toContain("local-1");
  expect(first.stdout).toMatch(/Settings → API Keys থেকে URL ও Publishable key/);
});

it("npm run keys:online: আলাদা file, Docker-এর কিছুই নেয় না, Groq key আর email নেয়", () => {
  const local = "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nSUPABASE_SECRET_KEY=sb_secret_local-1\nGROQ_API_KEY=mine\nCRON_SECRET=local-cron-secret-1234\nVAPID_SUBJECT=mailto:me@mail.test\n";
  const { first } = run(local, "", DOCKER, "");
  expect(first.status).toBe(1); // the three values from the Supabase dashboard are still to come
  expect(first.file).not.toMatch(/local-1|127\.0\.0\.1|local-cron/);
  expect(first.value("GROQ_API_KEY")).toBe("mine");
  expect(first.value("VAPID_SUBJECT")).toBe("mailto:me@mail.test");
  expect(first.value("CRON_SECRET")).toHaveLength(64);
  expect(first.stdout).toMatch(/✗ SUPABASE_SECRET_KEY: .*\.env\.online/);
  expect(first.stdout).not.toContain("mine");
});

it("npm run keys:online: ভুল করে বসানো Docker-এর ঠিকানা তুলে দেয়, আসলটা রাখে", () => {
  const wrong = "NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local-1\nSUPABASE_SECRET_KEY=sb_secret_local-1\n";
  expect(run(null, "me@mail.test\n", DOCKER, wrong).first.file).not.toMatch(/local-1|localhost/);
  const right = wrong.replace("http://localhost:54321", "https://abc.supabase.co").replaceAll("local-1", "real");
  const { first } = run(null, "me@mail.test\n", DOCKER, right);
  expect(first.status).toBe(0);
  expect(first.value("SUPABASE_SECRET_KEY")).toBe("sb_secret_real");
  expect(first.stdout).toContain("npm run check:online");
});
