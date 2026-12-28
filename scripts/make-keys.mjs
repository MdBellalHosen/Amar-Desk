// With Supabase running in Docker, puts its address and its publishable key into .env.local.
// A value that is already there is never changed, and no value is printed.
// Run: npm run keys
//
// npm run keys:online prepares .env.online, the file whose values go to Vercel. It never takes anything
// from Docker: a phone cannot reach an address on this computer. Only the Groq key comes from .env.local.

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const ONLINE = process.argv.includes("--online");
const FILE = ONLINE ? ".env.online" : ".env.local";
if (!existsSync(FILE)) copyFileSync(".env.example", FILE);
let text = readFileSync(FILE, "utf8");
const newline = text.includes("\r\n") ? "\r\n" : "\n"; // keep what the editor on Windows uses

const pattern = (name) => new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(.*?)[ \\t]*$`, "m");
const valueIn = (source, name) => (pattern(name).exec(source)?.[1] ?? "").replace(/^(["'])(.*)\1$/, "$2");
const get = (name) => valueIn(text, name);
function set(name, value) {
  if (pattern(name).test(text)) text = text.replace(pattern(name), () => `${name}=${value}`);
  else text += `${text === "" || text.endsWith("\n") ? "" : newline}${name}=${value}${newline}`;
}
const say = (ok, name, words) => console.log(`${ok ? "✓" : "✗"} ${name}: ${words}`);

// Supabase in Docker, unless the file already points at a real project.
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/;
const address = get("NEXT_PUBLIC_SUPABASE_URL");
const isLocal = !ONLINE && (address === "" || LOCAL.test(`${address}/`));
if (ONLINE && LOCAL.test(`${address}/`)) {
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) set(name, "");
}
const docker = isLocal ? (spawnSync("npx supabase status -o env", { shell: true, encoding: "utf8" }).stdout ?? "") : "";
const fromDocker = (name, shape) => new RegExp(`^${name}="?(${shape})"?\\s*$`, "m").exec(docker)?.[1];

let ready = /^(sb_publishable_|eyJ)[\w.-]+$/.test(get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")) && get("NEXT_PUBLIC_SUPABASE_URL") !== "";
if (ready) {
  say(true, "Supabase-এর ঠিকানা ও Publishable key", "আগে থেকেই আছে, বদলানো হয়নি");
} else {
  const key = fromDocker("PUBLISHABLE_KEY", "sb_publishable_[\\w-]+");
  if (key) {
    set("NEXT_PUBLIC_SUPABASE_URL", fromDocker("API_URL", "http[^\"\\s]+") ?? "http://127.0.0.1:54321");
    set("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
    ready = true;
  }
  const why = isLocal
    ? "পাওয়া যায়নি। Docker Desktop খুলে npx supabase start চালান, তারপর আবার npm run keys"
    : `Supabase dashboard → Settings → API Keys থেকে URL ও Publishable key নিয়ে ${FILE}-এ বসান`;
  say(ready, "Supabase-এর ঠিকানা ও Publishable key", ready ? "Docker-এর Supabase থেকে নেওয়া হয়েছে" : why);
}

const groq = ONLINE && !get("GROQ_API_KEY") && existsSync(".env.local") && valueIn(readFileSync(".env.local", "utf8"), "GROQ_API_KEY");
if (groq) set("GROQ_API_KEY", groq);
// Not a reason to stop: only the AI Chat waits for it.
if (get("GROQ_API_KEY")) say(true, "GROQ_API_KEY", groq ? ".env.local থেকে নেওয়া হয়েছে" : "আগে থেকেই আছে, বদলানো হয়নি");
else console.log(`- GROQ_API_KEY: খালি। AI Chat চাইলে console.groq.com থেকে নিয়ে ${FILE}-এ বসান`);

writeFileSync(FILE, text);
const next = ONLINE ? "এবার npm run check:online চালান।" : "App বন্ধ করে আবার চালু করুন।";
console.log(`\n${ready ? next : `যেটাতে ✗ আছে সেটা ${FILE}-এ বাকি।`}`);
process.exit(ready ? 0 : 1);
