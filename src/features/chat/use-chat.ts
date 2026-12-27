import { useEffect, useRef, useState } from "react";
import { isScope, SCOPES } from "./scopes";
import type { ChatEvent, ChatMessage } from "./types";

type Start = { thread: string | null; messages: ChatMessage[]; used: number };

const NO_CONNECTION = "Server-এ পৌঁছানো যাচ্ছে না। Internet দেখে আবার পাঠান।";

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader(); // Safari cannot loop over a stream directly
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + decoder.decode(value, { stream: !done })).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as ChatEvent;
    if (done) return;
  }
}

/** One conversation: what is on the screen, and the question that is being answered. */
export function useChat(start: Start) {
  const [messages, setMessages] = useState(start.messages);
  const [used, setUsed] = useState(start.used);
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState<string>();
  const [error, setError] = useState<string>();
  const thread = useRef(start.thread);
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  /** Resolves to false when the question did not get a full answer, so the text can go back into the box. */
  async function send(text: string, sure: boolean): Promise<boolean> {
    const question: ChatMessage = { id: crypto.randomUUID(), role: "user", content: text, proposals: [] };
    const answerId = crypto.randomUUID();
    const change = (edit: (answer: ChatMessage) => ChatMessage) =>
      setMessages((now) => now.map((message) => (message.id === answerId ? edit(message) : message)));

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    setMessages((now) => [...now, question, { id: answerId, role: "assistant", content: "", proposals: [] }]);
    let accepted = false;
    let failed = false;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ thread: thread.current, text, sure }),
        signal: controller.signal,
      });
      if (response.redirected) {
        window.location.reload(); // the session ended, so this leads to the login page
        return false;
      }
      if (!response.ok || !response.body) {
        const { error: message } = (await response.json().catch(() => ({}))) as { error?: string };
        setError(message ?? NO_CONNECTION);
        failed = true;
        return false;
      }
      accepted = true;
      for await (const event of readEvents(response.body)) {
        switch (event.type) {
          case "thread":
            if (thread.current === null) window.history.replaceState(null, "", `/chat/${event.id}`);
            thread.current = event.id;
            break;
          case "looking":
            setLooking(isScope(event.scope) ? SCOPES[event.scope].name : undefined);
            break;
          case "text":
            setLooking(undefined);
            change((answer) => ({ ...answer, content: answer.content + event.text }));
            break;
          case "proposal":
            change((answer) => ({ ...answer, proposals: [...answer.proposals, event.proposal] }));
            break;
          case "usage":
            setUsed(event.used);
            break;
          case "error":
            setError(event.message);
            failed = true;
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(NO_CONNECTION);
        failed = true;
      }
    } finally {
      setBusy(false);
      setLooking(undefined);
      // An empty answer leaves the screen, and so does a question that the server never took.
      setMessages((now) =>
        now.filter(
          (message) =>
            (message.id !== answerId || message.content.trim() !== "" || message.proposals.length > 0) &&
            (message.id !== question.id || accepted),
        ),
      );
    }
    return !failed;
  }

  function reset() {
    request.current?.abort();
    thread.current = null;
    setMessages([]);
    setError(undefined);
  }

  return { reset, messages, used, busy, looking, error, send, stop: () => request.current?.abort() };
}
