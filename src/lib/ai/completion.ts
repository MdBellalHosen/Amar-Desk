import "server-only";
import { toBanglaDigits } from "@/lib/digits";
import { aiEnv } from "./env";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type AiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolDefinition = { type: "function"; function: { name: string; description: string; parameters: object } };

/** `message` is ready to show. It never contains what was asked or answered. */
export class AiError extends Error {}

function waitText(response: Response) {
  const seconds = Number(response.headers.get("retry-after"));
  if (!seconds) return "কিছুক্ষণ পর";
  if (seconds < 90) return "এক মিনিট পর";
  return seconds < 5400 ? `${toBanglaDigits(Math.ceil(seconds / 60))} মিনিট পর` : `${toBanglaDigits(Math.round(seconds / 3600))} ঘণ্টা পর`;
}

function problemWith(response: Response): string {
  switch (response.status) {
    case 401:
    case 403:
      return "GROQ_API_KEY ঠিক নেই বা বন্ধ করা আছে। নতুন key বসান।";
    case 404:
      return "AI_MODEL-এর নামটা এই AI service-এ নেই।";
    case 413:
      return "একবারে অনেক বেশি তথ্য হয়ে গেছে। ছোট করে বা কম দিনের জন্য জিজ্ঞেস করুন।";
    case 429:
      return `AI-এর free সীমা এখন শেষ। ${waitText(response)} আবার চেষ্টা করুন। কোনো টাকা কাটা হবে না।`;
    case 400:
      return "AI এবার ঠিকমতো উত্তর বানাতে পারেনি। একটু অন্যভাবে লিখে আবার পাঠান।";
    default:
      return "AI service এখন সাড়া দিচ্ছে না। একটু পর আবার চেষ্টা করুন।";
  }
}

type Delta = {
  content?: string | null;
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
};
type Chunk = {
  choices?: { delta?: Delta }[];
  usage?: { total_tokens?: number } | null;
  x_groq?: { usage?: { total_tokens?: number } };
  error?: unknown;
};

type Ask = { messages: AiMessage[]; tools: ToolDefinition[]; signal: AbortSignal; onText: (text: string) => void };

/** One request to the AI, read as it comes in. */
export async function complete({ messages, tools, signal, onText }: Ask) {
  const env = aiEnv();
  if (!env) throw new AiError("GROQ_API_KEY বসানো নেই।");
  const response = await fetch(`${env.url}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: env.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 1500,
      temperature: 0.3,
      ...(tools.length > 0 ? { tools } : {}),
      // Only this family knows these two. Its thinking is not shown and not kept.
      ...(env.model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
    }),
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(50_000)]),
  }).catch((error: Error) => {
    if (signal.aborted) throw error;
    throw new AiError("AI service-এ পৌঁছানো যাচ্ছে না। একটু পর আবার চেষ্টা করুন।");
  });
  if (!response.ok || !response.body) throw new AiError(problemWith(response));

  let text = "";
  let tokens = 0;
  const calls: ToolCall[] = [];
  const read = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (data === "" || data === "[DONE]") return;
    const chunk = JSON.parse(data) as Chunk;
    if (chunk.error) throw new AiError("AI এবার ঠিকমতো উত্তর বানাতে পারেনি। একটু অন্যভাবে লিখে আবার পাঠান।");
    tokens = chunk.usage?.total_tokens ?? chunk.x_groq?.usage?.total_tokens ?? tokens;
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) {
      text += delta.content;
      onText(delta.content);
    }
    for (const part of delta?.tool_calls ?? []) {
      const call = (calls[part.index] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name = part.function.name;
      call.function.arguments += part.function?.arguments ?? "";
    }
  };

  const decoder = new TextDecoder();
  let rest = "";
  try {
    for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
      const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
      rest = lines.pop()!;
      lines.forEach(read);
    }
    read(rest + decoder.decode());
  } catch (error) {
    if (error instanceof AiError || signal.aborted) throw error;
    throw new AiError("উত্তর মাঝপথে থেমে গেছে। আবার চেষ্টা করুন।");
  }
  return { text, tokens, calls: calls.filter(Boolean) };
}
