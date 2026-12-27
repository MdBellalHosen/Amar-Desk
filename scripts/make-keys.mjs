// Fills in the keys that nobody hands out, because each installation makes its own: VAPID and CRON_SECRET.
// With Supabase running in Docker it also copies the local secret key. Values go straight into
// .env.local and are never printed. A value that is already there is never changed.
// Run: npm run keys

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { generateVAPIDKeys } from "web-push";

const FILE = ".env.local";
if (!existsSync(FILE)) copyFileSync(".env.example", FILE);
let text = readFileSync(FILE, "utf8");
const newline = text.includes("\r\n") ? "\r\n" : "\n"; // keep what the editor on Windows uses

const pattern = (name) => new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(.*?)[ \\t]*$`, "m");
const get = (name) => (pattern(name).exec(text)?.[1] ?? "").replace(/^(["'])(.*)\1$/, "$2");
function set(name, value) {
  if (pattern(name).test(text)) text = text.replace(pattern(name), () => `${name}=${value}`);
  else text += `${text === "" || text.endsWith("\n") ? "" : newline}${name}=${value}${newline}`;
}
const say = (ok, name, words) => console.log(`${ok ? "✓" : "✗"} ${name}: ${words}`);
let missing = false;

// The two halves belong together, so one without the other is a mistake for the Admin to look at.
const halves = [get("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), get("VAPID_PRIVATE_KEY")];
if (halves[0] && halves[1]) {
  say(true, "VAPID key", "আগে থেকেই আছে, বদলানো হয়নি");
} else if (halves[0] || halves[1]) {
  missing = true;
  say(false, "VAPID key", "দুটোর একটা নেই। দুটো লাইনই খালি করে আবার চালান");
} else {
  const { publicKey, privateKey } = generateVAPIDKeys();
  set("NEXT_PUBLIC_VAPID_PUBLIC_KEY", publicKey);
  set("VAPID_PRIVATE_KEY", privateKey);
  say(true, "VAPID key", "নতুন জোড়া বানানো হয়েছে");
}

const isEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !/@example\.(com|org)$/i.test(email);
const isContact = (subject) => subject.startsWith("https://") || (subject.startsWith("mailto:") && isEmail(subject.slice(7)));
if (isContact(get("VAPID_SUBJECT"))) {
  say(true, "VAPID_SUBJECT", "আগে থেকেই আছে");
} else {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const email = (await prompt.question("আপনার email (Apple বা Google সমস্যা হলে জানাতে পারে): ").catch(() => "")).trim();
  prompt.close();
  if (isEmail(email)) set("VAPID_SUBJECT", `mailto:${email}`);
  else missing = true;
  say(isEmail(email), "VAPID_SUBJECT", isEmail(email) ? "বসানো হয়েছে" : "আসল email দিয়ে আবার চালান");
}

if (get("CRON_SECRET").length >= 16) {
  say(true, "CRON_SECRET", "আগে থেকেই আছে, বদলানো হয়নি");
} else {
  set("CRON_SECRET", randomBytes(32).toString("hex"));
  say(true, "CRON_SECRET", "বানানো হয়েছে");
}

const local = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(`${get("NEXT_PUBLIC_SUPABASE_URL")}/`);
if (get("SUPABASE_SECRET_KEY")) {
  say(true, "SUPABASE_SECRET_KEY", "আগে থেকেই আছে, বদলানো হয়নি");
} else if (local) {
  const { stdout } = spawnSync("npx supabase status -o env", { shell: true, encoding: "utf8" });
  const key = /sb_secret_[\w-]+/.exec(stdout ?? "")?.[0];
  if (key) set("SUPABASE_SECRET_KEY", key);
  else missing = true;
  say(Boolean(key), "SUPABASE_SECRET_KEY", key ? "Docker-এর Supabase থেকে নেওয়া হয়েছে" : "পাওয়া যায়নি। npx supabase start চালিয়ে আবার চেষ্টা করুন");
} else {
  missing = true;
  say(false, "SUPABASE_SECRET_KEY", "Supabase dashboard → Settings → API Keys থেকে secret key নিয়ে .env.local-এ নিজে বসান");
}

writeFileSync(FILE, text);
console.log(missing ? "\nযেগুলোতে ✗ আছে সেগুলো বাকি।" : "\nসব key তৈরি। App বন্ধ করে আবার চালু করুন।");
process.exit(missing ? 1 : 0);
