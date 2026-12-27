import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, complete } from "@/lib/ai/completion";
import { findSecret } from "@/lib/ai/secrets";

describe("পাঠানোর আগে গোপন কিছু ধরা (M02)", () => {
  it.each([
    ["আমার card 4111 1111 1111 1111 দিয়ে দিয়েছি", "card number"],
    ["৪১১১-১১১১-১১১১-১১১১", "card number"],
    ["facebook password: Kite48", "password বা code"],
    ["amar otp holo 482913", "password বা code"],
    ["পিন হলো ৪৮২১", "password বা code"],
    ["GitHub password is Tr4il-Mango", "password বা code"],
    ["cvv 123", "password বা code"],
    ["এই key টা gsk_abcdEFGH1234 রাখো", "API key"],
    ["ghp_abcdefgh12345678", "API key"],
  ])("%s", (text, kind) => expect(findSecret(text)).toBe(kind));

  it.each([
    "এই মাসে খাবারে কত খরচ হলো?",
    "আমার password কীভাবে বদলাব?",
    "pin করা note-গুলো দেখাও",
    "Internet bill 1200 টাকা bKash থেকে দিয়েছি",
    "কাল ৫টায় 01712345678 নম্বরে call করতে মনে করাও",
    "opinion 2026 নিয়ে note",
    "order number 1234567890123",
    "2026-12-28 তারিখে 250.50 টাকা",
  ])("সাধারণ কথায় থামায় না: %s", (text) => expect(findSecret(text)).toBeNull());
});

describe("AI-এর উত্তর পড়া", () => {
  const signal = new AbortController().signal;
  const ask = (onText: (text: string) => void = () => {}) => complete({ messages: [{ role: "user", content: "hi" }], tools: [], signal, onText });
  const answer = (parts: (string | Uint8Array)[], init?: ResponseInit) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(typeof part === "string" ? encoder.encode(part) : part);
        controller.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));
  };
  const data = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
  const text = (content: string) => data({ choices: [{ delta: { content } }] });

  beforeEach(() => vi.stubEnv("GROQ_API_KEY", "k"));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("যেখানেই কাটা পড়ুক, বাংলা অক্ষর আর tool call জোড়া লাগে", async () => {
    const all = new TextEncoder().encode(
      text("ঠিক ") +
        text("আছে") +
        data({ choices: [{ delta: { tool_calls: [{ index: 0, id: "a", function: { name: "get_tasks", arguments: '{"vi' } }] } }] }) +
        data({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'ew":"all"}' } }] } }] }) +
        data({ choices: [], usage: { total_tokens: 42 } }) +
        "data: [DONE]\n\n",
    );
    for (const size of [1, 7, 50]) {
      answer(Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size)));
      const seen: string[] = [];
      expect(await ask((part) => seen.push(part))).toEqual({
        text: "ঠিক আছে",
        tokens: 42,
        calls: [{ id: "a", type: "function", function: { name: "get_tasks", arguments: '{"view":"all"}' } }],
      });
      expect(seen).toEqual(["ঠিক ", "আছে"]);
    }
  });

  it("সীমা শেষ হলে কখন আবার হবে বলে", async () => {
    for (const [wait, words] of [["20", "এক মিনিট পর"], ["600", "১০ মিনিট পর"], ["43200", "১২ ঘণ্টা পর"]]) {
      answer(["{}"], { status: 429, headers: { "retry-after": wait } });
      await expect(ask()).rejects.toThrow(words);
    }
    answer(["{}"], { status: 401 });
    await expect(ask()).rejects.toThrow(/GROQ_API_KEY/);
    answer([text("অর্ধেক"), data({ error: { message: "tool_use_failed" } })]);
    await expect(ask()).rejects.toBeInstanceOf(AiError);
  });

  it("key ঠিকানায় বা লেখায় যায় না, শুধু header-এ", async () => {
    answer([text("ok")]);
    await ask();
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(String(init.body)).not.toContain('"k"');
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer k");
  });
});
