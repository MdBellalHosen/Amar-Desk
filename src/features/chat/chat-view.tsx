"use client";

import { ArrowUp, Plus, SlidersHorizontal, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { NoteBody } from "@/features/notes/note-body";
import { findSecret } from "@/lib/ai/secrets";
import { toBanglaDigits } from "@/lib/digits";
import { ProposalCard } from "./proposal-card";
import type { Scope } from "./scopes";
import type { ChatMessage } from "./types";
import { useChat } from "./use-chat";

type ChatViewProps = {
  thread: string | null;
  messages: ChatMessage[];
  scopes: Scope[];
  used: number;
  limit: number;
  today: string;
  /** Under the suggestions, before the first question: the earlier chats. */
  children?: ReactNode;
};

const IDEAS: Record<Scope, string> = {
  money: "এই মাসে কোথায় বেশি খরচ হলো?",
  attendance: "আমার attendance কেমন চলছে?",
  tasks: "কাল বিকাল ৫টায় ছাতা কেনার কথা মনে করিয়ে দাও",
  bills: "সামনে কোন কোন bill দিতে হবে?",
  notes: "আমার note-এ capstone নিয়ে কী লেখা আছে?",
  documents: "কোন document-এর মেয়াদ শেষ হয়ে আসছে?",
};

export function ChatView({ thread, messages: saved, scopes, used: usedBefore, limit, today, children }: ChatViewProps) {
  const router = useRouter();
  const { messages, used, busy, looking, error, send, stop, reset } = useChat({ thread, messages: saved, used: usedBefore });
  const [text, setText] = useState("");
  const [warning, setWarning] = useState<string>();
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = messages.length > 0;

  // Follow the answer while it grows, unless the Admin has scrolled up to read something.
  const last = messages.at(-1);
  const length = (last?.content.length ?? 0) + (last?.proposals.length ?? 0) * 1000;
  useEffect(() => {
    if (!started) return;
    const below = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
    if (below < 400) end.current?.scrollIntoView({ block: "end" });
  }, [started, messages.length, length]);

  async function ask(question: string, sure = false) {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    const secret = sure ? null : findSecret(trimmed);
    if (secret) {
      setText(question);
      return setWarning(secret);
    }
    setWarning(undefined);
    setText("");
    if (!(await send(trimmed, sure))) setText((now) => now || question);
  }

  return (
    <div className="-mb-9 flex min-h-[calc(100dvh-4.5rem-max(1.25rem,env(safe-area-inset-top))-env(safe-area-inset-bottom))] flex-col md:mb-0 md:min-h-[calc(100dvh-5rem)]">
      <header className="mb-5 flex items-start justify-between gap-2 px-4 md:px-0">
        <div>
          <h1 className="text-3xl font-semibold">Chat</h1>
          <p className="text-sm text-muted-foreground">
            আজ {toBanglaDigits(used)}/{toBanglaDigits(limit)} request
          </p>
        </div>
        <div className="-mr-2 flex">
          {started && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="নতুন chat"
              onClick={() => {
                reset();
                router.push("/chat");
                router.refresh(); // this page may be the same one, with an older list of chats
              }}
            >
              <Plus aria-hidden />
            </Button>
          )}
          <Button asChild variant="ghost" size="icon">
            <Link href="/chat/access" aria-label="AI কী দেখতে পারবে">
              <SlidersHorizontal aria-hidden />
            </Link>
          </Button>
        </div>
      </header>

      {started ? (
        <div role="log" aria-live="polite" aria-busy={busy} className="space-y-6 px-4 md:px-0">
          {messages.map((message) =>
            message.role === "user" ? (
              <p key={message.id} className="ml-auto w-fit max-w-[85%] rounded-md bg-secondary px-4 py-2.5 break-words whitespace-pre-wrap">
                {message.content}
              </p>
            ) : (
              <div key={message.id} className="space-y-4">
                {message.content ? (
                  <NoteBody source={message.content} links={false} />
                ) : (
                  <p className="text-muted-foreground motion-safe:animate-pulse">{looking ? `${looking} দেখছে…` : "ভাবছে…"}</p>
                )}
                {message.proposals.map((proposal) => (
                  <ProposalCard key={proposal.id} proposal={proposal} today={today} />
                ))}
              </div>
            ),
          )}
        </div>
      ) : (
        <>
          <div className="mb-8 px-4 md:px-0">
            {scopes.length === 0 ? (
              <>
                <p className="mb-3 text-muted-foreground">
                  AI এখন আপনার কোনো data দেখতে পারে না। কোনগুলো দেখতে পারবে, আপনি ঠিক করবেন।
                </p>
                <Button asChild size="sm">
                  <Link href="/chat/access">বেছে নিন</Link>
                </Button>
              </>
            ) : (
              <ul className="flex flex-col items-start gap-2">
                {scopes.map((scope) => (
                  <li key={scope}>
                    <Button variant="outline" size="sm" className="h-auto py-2 text-left whitespace-normal" onClick={() => ask(IDEAS[scope])}>
                      {IDEAS[scope]}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {children}
        </>
      )}

      <div ref={end} className="h-6 shrink-0 scroll-mb-44" />
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] mt-auto bg-background px-4 pt-2 pb-3 md:bottom-0 md:px-0">
        <div role="alert">
          {error && <p className="mb-2 text-destructive">{error}</p>}
          {warning && (
            <div className="mb-3 rounded-md border border-destructive bg-card p-3">
              <p>এতে {warning}-এর মতো কিছু আছে মনে হচ্ছে। পাঠালে সেটা AI service-এর কাছে চলে যাবে।</p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setWarning(undefined);
                    box.current?.focus();
                  }}
                >
                  মুছে ঠিক করি
                </Button>
                <Button size="sm" variant="outline" onClick={() => ask(text, true)}>
                  তবু পাঠান
                </Button>
              </div>
            </div>
          )}
        </div>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void ask(text);
          }}
          className="flex items-end gap-2"
        >
          <textarea
            ref={box}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setWarning(undefined);
            }}
            onKeyDown={(event: KeyboardEvent) => {
              // On a phone Enter makes a new line. With a real keyboard it sends.
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              if (!window.matchMedia("(pointer: fine)").matches) return;
              event.preventDefault();
              void ask(text);
            }}
            aria-label="প্রশ্ন"
            placeholder="প্রশ্ন করুন বা কিছু যোগ করতে বলুন"
            rows={1}
            maxLength={4000}
            className="field-sizing-content max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-md border border-input bg-card px-3.5 py-3 text-base placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button variant="outline" className="size-12 px-0" aria-label="থামান" onClick={stop}>
              <Square aria-hidden />
            </Button>
          ) : (
            <Button type="submit" className="size-12 px-0" aria-label="পাঠান" disabled={!text.trim()}>
              <ArrowUp aria-hidden />
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
