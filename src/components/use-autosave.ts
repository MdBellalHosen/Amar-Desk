"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const WAIT_MS = 800;
const RETRY_MS = 5000;

type Status = "new" | "saved" | "waiting" | "failed" | "conflict";
export const AUTOSAVE_TEXT: Record<Status, string> = {
  new: "লিখলে নিজে থেকেই save হবে",
  saved: "Save হয়েছে",
  waiting: "Save হচ্ছে…",
  failed: "Save হয়নি। Internet এলে আবার চেষ্টা হবে।",
  conflict: "এই লেখা অন্য device-এ বদলে গেছে। লেখাটা copy করে রেখে page refresh করুন।",
};

type Autosave<Draft> = {
  /** The version that is saved now. 0: nothing yet. */
  version: number;
  /** Saves the draft as this version. "conflict" means someone else already saved it, and nothing was overwritten. */
  save: (draft: Draft, version: number) => Promise<{ error?: string; conflict?: boolean }>;
  onFirstSave?: () => void;
  /** After the editor is gone, if anything was saved. */
  onLeave?: () => Promise<unknown>;
};

/**
 * Saves by itself a moment after the last key. One save at a time, always the newest text.
 * The settings are read once, when the editor opens.
 */
export function useAutosave<Draft>(settings: Autosave<Draft>) {
  const [{ version: opened, save, onFirstSave, onLeave }] = useState(settings);
  const [status, setStatus] = useState<Status>(opened > 0 ? "saved" : "new");
  const version = useRef(opened);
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
      const result = await save(draft, version.current + 1).catch(() => ({ error: "offline", conflict: false }));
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
        if (version.current === 1) onFirstSave?.();
        if (!waiting.current) setStatus("saved");
      }
    }
    running.current = false;
  }, [save, onFirstSave]);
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
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush()
        .then(() => (version.current !== opened ? onLeave?.() : undefined))
        .catch(() => {});
    };
  }, [flush, onLeave, opened]);

  const stop = () => {
    stopped.current = true;
    clearTimeout(timer.current);
  };
  return { status, change, stop, isSaved: () => version.current > 0 };
}
