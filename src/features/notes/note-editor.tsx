"use client";

import { Bold, Heading2, List, ListChecks, type LucideIcon, Pin, PinOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink } from "@/components/page-title";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toggleCheck, togglePrefix } from "@/lib/markdown";
import { parseTags } from "@/lib/tags";
import { deleteNote, pinNote, refreshNotes, saveNote } from "./actions";
import { NoteBody } from "./note-body";
import type { Note } from "./types";

const WAIT_MS = 800;
const RETRY_MS = 5000;

type Draft = { title: string; body: string; tags: string };
type Status = "new" | "saved" | "waiting" | "failed" | "conflict";
const STATUS: Record<Status, string> = {
  new: "লিখলে নিজে থেকেই save হবে",
  saved: "Save হয়েছে",
  waiting: "Save হচ্ছে…",
  failed: "Save হয়নি। Internet এলে আবার চেষ্টা হবে।",
  conflict: "এই note অন্য device-এ বদলে গেছে। লেখাটা copy করে রেখে page refresh করুন।",
};

/** Saves by itself a moment after the last key. One save at a time, always the newest text. */
function useAutosave(note: Note | null) {
  const [id] = useState(() => note?.id ?? crypto.randomUUID());
  const [status, setStatus] = useState<Status>(note ? "saved" : "new");
  const version = useRef(note?.version ?? 0);
  const waiting = useRef<Draft | null>(null);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopped = useRef(false);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current || stopped.current) return;
    running.current = true;
    while (waiting.current && !stopped.current) {
      const draft = waiting.current;
      waiting.current = null;
      const result = await saveNote({
        id,
        version: version.current + 1,
        title: draft.title.trim(),
        body: draft.body,
        tags: parseTags(draft.tags),
      }).catch(() => ({ error: "offline", conflict: false }));
      if (result.conflict) {
        stopped.current = true;
        setStatus("conflict");
      } else if (result.error) {
        waiting.current ??= draft; // keep the text, unless something newer is there already
        setStatus("failed");
        timer.current = setTimeout(() => void flushRef.current(), RETRY_MS);
        break;
      } else {
        version.current += 1;
        if (version.current === 1) window.history.replaceState(null, "", `/notes/${id}`);
        if (!waiting.current) setStatus("saved");
      }
    }
    running.current = false;
  }, [id]);
  const flushRef = useRef(flush);

  const change = useCallback(
    (draft: Draft) => {
      if (stopped.current) return;
      waiting.current = draft;
      setStatus("waiting");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), WAIT_MS);
    },
    [flush],
  );

  useEffect(() => {
    // Leaving the page or the app saves at once.
    const onHide = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", onHide);
    const opened = version.current;
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush().then(() => (version.current !== opened ? refreshNotes() : undefined)).catch(() => {});
    };
  }, [flush]);

  const stop = () => {
    stopped.current = true;
    clearTimeout(timer.current);
  };
  return { id, status, change, stop, isSaved: () => version.current > 0 };
}

const TOOLS: { label: string; icon: LucideIcon; prefix?: string }[] = [
  { label: "Checklist", icon: ListChecks, prefix: "- [ ] " },
  { label: "তালিকা", icon: List, prefix: "- " },
  { label: "উপশিরোনাম", icon: Heading2, prefix: "## " },
  { label: "মোটা অক্ষর", icon: Bold },
];

export function NoteEditor({ note }: { note: Note | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({
    title: note?.title ?? "",
    body: note?.body ?? "",
    tags: note?.tags.join(", ") ?? "",
  });
  const [mode, setMode] = useState<"write" | "read">(note?.body ? "read" : "write");
  const [pinned, setPinned] = useState(Boolean(note?.pinned_at));
  const { id, status, change, stop, isSaved } = useAutosave(note);
  const area = useRef<HTMLTextAreaElement>(null);

  function edit(next: Partial<Draft>) {
    const changed = { ...draft, ...next };
    setDraft(changed);
    change(changed);
  }

  function applyTool({ prefix }: (typeof TOOLS)[number]) {
    const { selectionStart, selectionEnd } = area.current!;
    const result = prefix
      ? togglePrefix(draft.body, selectionStart, selectionEnd, prefix)
      : {
          text: `${draft.body.slice(0, selectionStart)}**${draft.body.slice(selectionStart, selectionEnd)}**${draft.body.slice(selectionEnd)}`,
          cursor: selectionEnd + 2,
        };
    edit({ body: result.text });
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(result.cursor, result.cursor);
    });
  }

  async function togglePin() {
    if (!isSaved()) return toast("আগে কিছু লিখুন");
    setPinned(!pinned);
    const result = await pinNote({ id, pinned: !pinned }).catch(() => ({ error: "offline" }));
    if (result.error) {
      setPinned(pinned);
      toast("Save হয়নি। আবার চেষ্টা করুন।");
    }
  }

  async function remove() {
    stop();
    if (isSaved()) await deleteNote({ id }).catch(() => ({}));
    toast("মোছা হয়েছে");
    router.replace("/notes");
  }

  return (
    <div className="px-4 md:px-0">
      <div className="mb-2 flex items-center justify-between gap-3">
        <BackLink href="/notes" />
        <Button variant="ghost" size="icon" aria-pressed={pinned} aria-label="উপরে আটকে রাখুন" onClick={togglePin}>
          {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
        </Button>
      </div>
      <h1>
        <input
          value={draft.title}
          onChange={(event) => edit({ title: event.target.value })}
          aria-label="শিরোনাম"
          placeholder="শিরোনাম"
          maxLength={200}
          autoComplete="off"
          autoFocus={!note}
          className="w-full rounded-sm bg-transparent py-1 text-2xl font-semibold placeholder:text-muted-foreground"
        />
      </h1>
      <p
        role="status"
        className={status === "failed" || status === "conflict" ? "mb-3 text-sm text-destructive" : "mb-3 text-sm text-muted-foreground"}
      >
        {STATUS[status]}
      </p>
      <Choice
        legend="দেখা বা লেখা"
        hideLegend
        name="mode"
        options={[
          { value: "write", label: "লিখুন" },
          { value: "read", label: "দেখুন" },
        ]}
        value={mode}
        onChange={setMode}
        className="mb-3"
      />
      {mode === "write" ? (
        <>
          <div role="toolbar" aria-label="লেখার ধরন" className="mb-2 flex gap-1">
            {TOOLS.map((tool) => (
              <Button key={tool.label} variant="outline" size="icon" aria-label={tool.label} onClick={() => applyTool(tool)}>
                <tool.icon aria-hidden />
              </Button>
            ))}
          </div>
          <textarea
            ref={area}
            value={draft.body}
            onChange={(event) => edit({ body: event.target.value })}
            aria-label="লেখা"
            placeholder="এখানে লিখুন। Markdown চলে।"
            maxLength={100_000}
            className="field-sizing-content min-h-[45dvh] w-full rounded-md border border-input bg-card px-3.5 py-3 text-base"
          />
        </>
      ) : draft.body.trim() ? (
        <NoteBody source={draft.body} onToggle={(line) => edit({ body: toggleCheck(draft.body, line) })} />
      ) : (
        <p className="text-muted-foreground">এখনো কিছু লেখা হয়নি।</p>
      )}
      <div className="mt-5 space-y-4">
        <Input
          value={draft.tags}
          onChange={(event) => edit({ tags: event.target.value })}
          aria-label="Tag"
          placeholder="Tag, কমা দিয়ে আলাদা"
          autoComplete="off"
        />
        <ConfirmButton label="Note মুছুন" question="এই note আর ফেরানো যাবে না। মুছবেন?" onConfirm={remove} />
      </div>
    </div>
  );
}
