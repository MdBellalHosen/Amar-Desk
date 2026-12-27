import { z } from "zod";
import { systemPrompt } from "@/features/chat/prompt";
import { getMessages, getScopes, getThread } from "@/features/chat/queries";
import { runTool, toolsFor } from "@/features/chat/tools";
import type { ChatEvent, ChatMessage, Proposal } from "@/features/chat/types";
import { AiError, type AiMessage, complete } from "@/lib/ai/completion";
import { aiEnv } from "@/lib/ai/env";
import { findSecret } from "@/lib/ai/secrets";
import { getAccess, getSessionStatus } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const input = z.strictObject({
  thread: z.uuid().nullable(),
  text: z.string().trim().min(1).max(4000),
  /** The Admin was warned that this looks like a secret, and sends it anyway. */
  sure: z.boolean(),
});

const HISTORY = 8; // earlier messages that go along, so "আর গত মাসে?" still makes sense
const LONGEST = 1500; // characters of each
const ROUNDS = 4; // requests for one question at most

const refuse = (status: number, message: string) => Response.json({ error: message }, { status });

/** Another website must not be able to send a question with this session. */
function isOwnPage(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}

function forAi({ role, content, proposals }: ChatMessage): AiMessage {
  const cards = proposals.map(({ payload, status }) => `[card ${payload.kind}: ${status}]`).join(" ");
  const text = [content.slice(0, LONGEST), cards].filter(Boolean).join("\n");
  return role === "user" ? { role, content: text } : { role, content: text || "…" };
}

export async function POST(request: Request) {
  if (!isOwnPage(request)) return refuse(403, "এই অনুরোধ নেওয়া যাবে না।");
  if ((await getAccess()) !== "aal2") return refuse(401, "আবার login করুন।");
  const status = await getSessionStatus();
  if (!status.is_owner || !status.onboarding_done) return refuse(403, "আগে setup শেষ করুন।");
  const env = aiEnv();
  if (!env) return refuse(503, "GROQ_API_KEY বসানো নেই।");

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse(400, "প্রশ্নটা ৪০০০ অক্ষরের মধ্যে লিখুন।");
  const { text, sure } = parsed.data;
  if (!sure && findSecret(text)) return refuse(422, "এতে গোপন কিছু আছে মনে হচ্ছে।");

  const supabase = await createClient();
  const existing = parsed.data.thread ? await getThread(parsed.data.thread) : null;
  if (parsed.data.thread && !existing) return refuse(404, "এই chat আর নেই।");
  const thread = existing?.id ?? crypto.randomUUID();
  const [history, scopes] = await Promise.all([existing ? getMessages(thread, HISTORY) : [], getScopes()]);

  if (!existing) {
    const { error } = await supabase.from("chat_threads").insert({ id: thread, title: text.replace(/\s+/g, " ").slice(0, 80) });
    if (error) return refuse(500, "Chat শুরু করা গেল না। আবার চেষ্টা করুন।");
  }
  const { error } = await supabase.from("chat_messages").insert({ thread_id: thread, role: "user", content: text });
  if (error) return refuse(500, "প্রশ্নটা রাখা গেল না। আবার চেষ্টা করুন।");

  const encoder = new TextEncoder();
  const stopped = new AbortController(); // the page was closed or "থামান" was tapped
  request.signal.addEventListener("abort", () => stopped.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (!stopped.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      const tools = toolsFor(scopes);
      const messages: AiMessage[] = [
        { role: "system", content: systemPrompt(scopes, todayInDhaka()) },
        ...history.map(forAi),
        { role: "user", content: text },
      ];
      let answer = "";
      const proposals: Proposal[] = [];
      send({ type: "thread", id: thread });

      try {
        for (let round = 1; round <= ROUNDS; round++) {
          const [used] = await countRequest(env.model, env.dailyLimit);
          if (used === null) {
            throw new AiError(`আজকের ${toBanglaDigits(env.dailyLimit)}টা request শেষ। কাল আবার হবে।`);
          }
          send({ type: "usage", used, limit: env.dailyLimit });

          if (answer && !answer.endsWith("\n")) {
            answer += "\n\n";
            send({ type: "text", text: "\n\n" });
          }
          const { calls, tokens, text: said } = await complete({
            messages,
            tools,
            signal: stopped.signal,
            onText(part) {
              answer += part;
              send({ type: "text", text: part });
            },
          });
          if (tokens > 0) await supabase.rpc("add_ai_tokens", { model_name: env.model, amount: tokens });
          if (calls.length === 0) break;

          messages.push({ role: "assistant", content: said || null, tool_calls: calls });
          let onlyCards = true;
          for (const call of calls.slice(0, 6)) {
            const result = await runTool(call.function.name, call.function.arguments, scopes);
            if (result.scope) send({ type: "looking", scope: result.scope });
            if ("proposal" in result) {
              const proposal: Proposal = { id: crypto.randomUUID(), payload: result.proposal, status: "waiting" };
              proposals.push(proposal);
            } else {
              onlyCards = false;
            }
            const content =
              "proposal" in result ? "The card is shown. Nothing is saved yet." : JSON.stringify("data" in result ? result.data : { problem: result.problem });
            messages.push({ role: "tool", tool_call_id: call.id, content });
          }
          // The cards say it all. Another request would only spend the daily limit.
          if (onlyCards) break;
          if (round === ROUNDS) throw new AiError("এই প্রশ্নে অনেক ধাপ লাগছে। ছোট করে ভাগ করে জিজ্ঞেস করুন।");
        }
        if (!answer.trim()) {
          answer = proposals.length > 0 ? "দেখে নিন, ঠিক থাকলে save করুন।" : "এর উত্তর বানানো গেল না। অন্যভাবে জিজ্ঞেস করে দেখুন।";
          send({ type: "text", text: answer });
        }
      } catch (problem) {
        if (!stopped.signal.aborted) {
          const known = problem instanceof AiError;
          if (!known) console.error("Chat failed:", (problem as Error).name);
          send({ type: "error", message: known ? problem.message : "কোথাও একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
        }
      }

      if (answer.trim() || proposals.length > 0) {
        await keepAnswer(thread, answer.trim(), proposals);
        // Cards appear only after they are in the database, because saving reads them from there.
        for (const proposal of proposals) send({ type: "proposal", proposal });
      }
      if (!stopped.signal.aborted) controller.close();
    },
    cancel: () => stopped.abort(),
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "private, no-store", "x-accel-buffering": "no" },
  });

  async function countRequest(model: string, limit: number): Promise<[number | null]> {
    const { data, error } = await supabase.rpc("count_ai_request", { model_name: model, daily_limit: limit });
    if (error) throw error;
    return [data as number | null];
  }

  async function keepAnswer(threadId: string, content: string, cards: Proposal[]) {
    const id = crypto.randomUUID();
    await rows(supabase.from("chat_messages").insert({ id, thread_id: threadId, role: "assistant", content: content.slice(0, 20_000) }));
    if (cards.length > 0) {
      await rows(
        supabase.from("chat_proposals").insert(cards.map((card) => ({ id: card.id, message_id: id, kind: card.payload.kind, payload: card.payload }))),
      );
    }
    await supabase.from("chat_threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
  }
}
