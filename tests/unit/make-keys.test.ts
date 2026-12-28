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
function run(env: string | null, docker = "", online?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "keys-"));
  copyFileSync(example, join(cwd, ".env.example"));
  if (env !== null) writeFileSync(join(cwd, ".env.local"), env);
  if (online) writeFileSync(join(cwd, ".env.online"), online);
  mkdirSync(join(cwd, "bin"));
  writeFileSync(join(cwd, "bin/npx"), `#!/bin/sh\ncat <<'END'\n${docker}\nEND\n`);
  chmodSync(join(cwd, "bin/npx"), 0o755);
  const args = online === undefined ? [script] : [script, "--online"];
  const PATH = `${join(cwd, "bin")}:${process.env.PATH}`;
  const { stdout, status } = spawnSync(process.execPath, args, { cwd, encoding: "utf8", env: { ...process.env, PATH } });
  const file = readFileSync(join(cwd, online === undefined ? ".env.local" : ".env.online"), "utf8");
  const value = (name: string) => new RegExp(`^${name}=(.*?)\\r?$`, "m").exec(file)?.[1];
  return { stdout, status, file, value };
}

const DOCKER = ['API_URL="http://127.0.0.1:54321"', 'PUBLISHABLE_KEY="sb_publishable_local-1"', 'SECRET_KEY="sb_secret_local-1"'].join("\n");

it("npm run keys: যা আছে ছোঁয় না, আর কোনো মান দেখায় না", () => {
  const env = "NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\r\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_x\r\nGROQ_API_KEY=mine\r\n";
  const result = run(env, DOCKER);
  expect(result.status).toBe(0);
  expect(result.file).toBe(env);
  expect(result.stdout).not.toMatch(/mine|sb_publishable_x/);
});

it("npm run keys: .env.local না থাকলে বানায়, Docker চালু থাকলে Supabase-এর ঠিকানা ও key নিজে নেয়", () => {
  const off = run(null);
  expect(off.status).toBe(1);
  expect(off.stdout).toMatch(/✗ Supabase-এর ঠিকানা ও Publishable key: পাওয়া যায়নি/);
  const on = run("NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=এখানে_publishable_key\n", DOCKER);
  expect(on.status).toBe(0);
  expect(on.value("NEXT_PUBLIC_SUPABASE_URL")).toBe("http://127.0.0.1:54321");
  expect(on.value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")).toBe("sb_publishable_local-1");
  expect(on.file).not.toContain("sb_secret"); // the app has no use for it
  expect(run(null, DOCKER).status).toBe(0); // nothing prepared by hand
});

it("npm run keys: আসল project-এর ঠিকানায় Docker-এর key বসায় না", () => {
  const { status, file, stdout } = run("NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\n", DOCKER);
  expect(status).toBe(1);
  expect(file).not.toContain("local-1");
  expect(stdout).toMatch(/Settings → API Keys থেকে URL ও Publishable key/);
});

it("npm run keys:online: আলাদা file, Docker-এর কিছুই নেয় না, শুধু Groq key নেয়", () => {
  const local = "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nGROQ_API_KEY=mine\n";
  const first = run(local, DOCKER, "");
  expect(first.status).toBe(1); // the address and the key from the Supabase dashboard are still to come
  expect(first.file).not.toMatch(/local-1|127\.0\.0\.1/);
  expect(first.value("GROQ_API_KEY")).toBe("mine");
  expect(first.stdout).not.toContain("mine");

  const wrong = "NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local-1\n";
  expect(run(null, DOCKER, wrong).file).not.toMatch(/local-1|localhost/); // put there by mistake
  const right = run(null, DOCKER, wrong.replace("http://localhost:54321", "https://abc.supabase.co").replace("local-1", "real"));
  expect(right.status).toBe(0);
  expect(right.stdout).toContain("npm run check:online");
});
