"use client";

import { useEffect, useState } from "react";

type Toast = { text: string; undo?: () => void };
const EVENT = "amar-desk-toast";

export function toast(text: string, undo?: () => void) {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { text, undo } }));
}

/** One short message above the tabs. A new one replaces the old one. */
export function Toaster() {
  const [current, setCurrent] = useState<Toast>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function show(event: Event) {
      const next = (event as CustomEvent<Toast>).detail;
      clearTimeout(timer);
      setCurrent(next);
      timer = setTimeout(() => setCurrent(undefined), next.undo ? 6000 : next.text.length > 40 ? 5000 : 2500);
    }
    window.addEventListener(EVENT, show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(EVENT, show);
    };
  }, []);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-45 flex justify-center px-4 md:bottom-6"
    >
      {current && (
        <p className="pointer-events-auto flex min-h-11 items-center gap-4 rounded-md bg-foreground px-4 py-1 text-background duration-200 animate-in fade-in-0 slide-in-from-bottom-2">
          {current.text}
          {current.undo && (
            <button
              type="button"
              className="min-h-11 font-medium underline underline-offset-4"
              onClick={() => {
                current.undo?.();
                setCurrent(undefined);
              }}
            >
              ফিরিয়ে আনুন
            </button>
          )}
        </p>
      )}
    </div>
  );
}
