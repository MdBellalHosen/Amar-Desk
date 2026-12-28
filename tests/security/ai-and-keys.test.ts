import { readdir, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { systemPrompt } from "@/features/chat/prompt";
import { SCOPE_KEYS, type Scope } from "@/features/chat/scopes";
import { runTool, TOOLS, toolsFor } from "@/features/chat/tools";

const src = new URL("../../src/", import.meta.url);
const files = (await readdir(src, { recursive: true })).filter((name) => /\.tsx?$/.test(name));
const sources = await Promise.all(files.map(async (name) => ({ name, text: await readFile(new URL(name, src), "utf8") })));
const using = (pattern: RegExp) => sources.filter(({ text }) => pattern.test(text)).map(({ name }) => name).sort();

describe("PRD section 10: key browser-এ যায় না", () => {
  it("Supabase-এর secret key কোথাও নেই, Groq key শুধু এক জায়গায়", () => {
    expect(using(/SUPABASE_SECRET_KEY|SERVICE_ROLE/)).toEqual([]);
    expect(using(/process\.env\.GROQ_API_KEY/)).toEqual(["lib/ai/env.ts"]);
    // The database's own secrets: what a page is given can never hold one.
    expect(using(/cron_secret/)).toEqual([]);
    expect(using(/private_key/)).toEqual(["features/notifications/actions.ts", "lib/push/send.ts"]);
  });

  it("যে file key পড়ে সেটা browser-এর code-এ ঢুকলে build থেমে যায়", () => {
    for (const { name, text } of sources) {
      if (/process\.env\.GROQ_API_KEY/.test(text)) {
        expect(text, name).toMatch(/^import "server-only";/);
      }
    }
  });
});

describe("AI কখনো পাবে না: Vault, Locked document, Journal (PRD M02)", () => {
  const chat = sources.filter(({ name }) => name.startsWith("features/chat/") || name.startsWith("lib/ai/") || name.startsWith("app/api/chat/"));

  it("Chat-এর কোনো code vault, encryption বা locked data ছোঁয় না", () => {
    expect(chat.length).toBeGreaterThan(8);
    for (const { name, text } of chat) {
      expect(text, name).not.toMatch(/features\/vault|lib\/crypto|vault_items|vault_keys|journal_entries|meta_ciphertext|features\/documents/);
    }
  });

  it("Document-এর tool শুধু normal document চায়", () => {
    const tools = chat.find(({ name }) => name.endsWith("chat/tools.ts"))!.text;
    expect(tools.match(/from\("documents"\)/g)).toHaveLength(1);
    expect(tools).toMatch(/from\("documents"\)\s*\.select\("title,folder,expires_on,tags"\)\s*\.eq\("mode", "normal"\)/);
  });

  it("সব বন্ধ থাকলে কোনো tool যায় না, একটা চালু করলে শুধু তারটা", () => {
    expect(toolsFor([])).toEqual([]);
    for (const scope of SCOPE_KEYS) {
      const names = toolsFor([scope]).map((tool) => tool.function.name);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(TOOLS[name].scope).toBe(scope);
    }
    expect(toolsFor(SCOPE_KEYS)).toHaveLength(Object.keys(TOOLS).length);
  });

  it("AI নাম বানিয়ে বা অনুমতি ছাড়া tool চাইলে কিছু পায় না", async () => {
    for (const [name, scopes] of [
      ["get_vault_items", SCOPE_KEYS],
      ["constructor", SCOPE_KEYS],
      ["get_money_summary", ["tasks"] as Scope[]],
    ] as const) {
      expect(await runTool(name, "{}", scopes)).toEqual({ problem: "There is no such tool, or the user has not allowed it." });
    }
    expect(await runTool("get_tasks", "{not json", SCOPE_KEYS)).toHaveProperty("problem");
    expect(await runTool("get_tasks", '{"view":"everything"}', SCOPE_KEYS)).toHaveProperty("problem");
  });

  it("লেখার কোনো tool নেই, শুধু card বানানোর", () => {
    for (const name of Object.keys(TOOLS)) expect(name).toMatch(/^(get|find|search|propose)_/);
    const code = chat.find(({ name }) => name.endsWith("chat/tools.ts"))!.text;
    expect(code).not.toMatch(/\.(insert|update|upsert|delete)\(|\/actions"/);
  });

  it("একবারের প্রশ্নে সঙ্গে যাওয়া লেখা free সীমার তুলনায় ছোট", () => {
    const text = systemPrompt(SCOPE_KEYS, "2026-12-28") + JSON.stringify(toolsFor(SCOPE_KEYS));
    // About 4 characters a token. The free plan allows 8,000 tokens a minute, for one or two requests.
    expect(text.length / 4).toBeLessThan(2500);
  });
});
