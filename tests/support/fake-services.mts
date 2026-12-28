// Stand-ins for the two services outside Supabase: the AI, and the browsers' push services.
// The AI says what a test told it to say, in the streaming format of Groq's API.
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_SERVICES_PORT ?? 54398);

type Reply = {
  text?: string;
  calls?: { name: string; args: unknown }[];
  status?: number;
  headers?: Record<string, string>;
  /** Milliseconds between two pieces of the answer. */
  slow?: number;
};
let script: Reply[] = [];
let asked: { authorization?: string; body: unknown }[] = [];
let pushed: { path: string; headers: Record<string, unknown>; body: string }[] = [];
let pushStatus = 201;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

createServer(async (request, response) => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const raw = Buffer.concat(parts);
  const path = request.url!;
  const json = (value: unknown, status = 200) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };

  if (path === "/test/reset") {
    [script, asked, pushed, pushStatus] = [[], [], [], 201];
    return json({});
  }
  if (path === "/test/script") {
    script = JSON.parse(raw.toString()) as Reply[];
    return json({});
  }
  if (path === "/test/push-status") {
    pushStatus = Number(raw.toString());
    return json({});
  }
  if (path === "/test/asked") return json(asked);
  if (path === "/test/pushed") return json(pushed);

  if (path.startsWith("/push/")) {
    pushed.push({ path, headers: request.headers, body: raw.toString("base64") });
    return void response.writeHead(pushStatus).end();
  }

  // A web page, for the title of a bookmark.
  if (path.startsWith("/article/")) {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return void response.end("<!doctype html><html><head><title>PostgreSQL &amp; RLS সহজ ভাষায়</title></head><body></body></html>");
  }

  if (path !== "/openai/v1/chat/completions") return json({ error: "not found" }, 404);
  asked.push({ authorization: request.headers.authorization, body: JSON.parse(raw.toString()) });
  const reply = script.shift() ?? { text: "ঠিক আছে।" };
  if (reply.status) {
    response.writeHead(reply.status, { "content-type": "application/json", ...reply.headers });
    return void response.end(JSON.stringify({ error: { message: "refused by the test" } }));
  }

  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = async (choice: object | null, extra: object = {}) => {
    response.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: choice ? [choice] : [], ...extra })}\n\n`);
    if (reply.slow) await pause(reply.slow);
  };
  await send({ index: 0, delta: { role: "assistant", content: "" } });
  for (const word of reply.text?.match(/\S+\s*/g) ?? []) await send({ index: 0, delta: { content: word } });
  for (const [index, { name, args }] of (reply.calls ?? []).entries()) {
    const text = JSON.stringify(args);
    const half = Math.ceil(text.length / 2);
    await send({ index: 0, delta: { tool_calls: [{ index, id: `call_${index}`, type: "function", function: { name, arguments: text.slice(0, half) } }] } });
    await send({ index: 0, delta: { tool_calls: [{ index, function: { arguments: text.slice(half) } }] } });
  }
  await send({ index: 0, delta: {}, finish_reason: reply.calls ? "tool_calls" : "stop" });
  await send(null, { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
  response.end("data: [DONE]\n\n");
}).listen(PORT, "127.0.0.1", () => console.log(`Fake services on http://127.0.0.1:${PORT}`));
