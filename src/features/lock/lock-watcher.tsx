"use client";

import { useEffect } from "react";
import { LEFT_COOKIE } from "@/lib/auth/routes";

const RETURN_MS = 60 * 1000;
const TELL_MS = 60 * 1000; // well inside OPEN_SECONDS
const COVERED = "data-covered"; // globals.css

const markLeft = () => {
  document.cookie = `${LEFT_COOKIE}=1; path=/; max-age=86400; samesite=lax`;
};
const clearLeft = () => {
  document.cookie = `${LEFT_COOKIE}=; path=/; max-age=0`;
};

/**
 * Closes the lock when the app is left, and hides the page in the phone's app switcher.
 * The note is a cookie written here, not a request: there may be no internet or no time for one.
 */
export function LockWatcher() {
  useEffect(() => {
    const root = document.documentElement;
    let toOtherPage = false;
    let leftAt: number | null = null;

    const lock = () => {
      root.setAttribute(COVERED, "");
      markLeft();
      location.replace(`/lock?to=${encodeURIComponent(location.pathname)}`);
    };
    const keepOpen = async () => {
      // Without internet nothing can be opened anyway, so the page stays as it is.
      const response = await fetch("/api/open", { redirect: "manual" }).catch(() => null);
      if (response?.type === "opaqueredirect" && document.visibilityState === "visible") lock();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (toOtherPage) return;
        root.setAttribute(COVERED, "");
        markLeft();
        leftAt = Date.now();
      } else if (leftAt !== null) {
        const quick = Date.now() - leftAt < RETURN_MS;
        leftAt = null;
        if (!quick) return lock();
        clearLeft();
        root.removeAttribute(COVERED);
        void keepOpen();
      }
    };
    const timer = setInterval(() => document.visibilityState === "visible" && void keepOpen(), TELL_MS);
    const onPageHide = () => {
      toOtherPage = true;
    };
    const onPageShow = (event: PageTransitionEvent) => {
      toOtherPage = false;
      if (event.persisted) location.reload(); // kept from before, maybe from before the lock closed
    };

    // On window and first, so that nothing asks the server for a page before the note is gone.
    window.addEventListener("visibilitychange", onVisibility, { capture: true });
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearInterval(timer);
      window.removeEventListener("visibilitychange", onVisibility, { capture: true });
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      root.removeAttribute(COVERED);
    };
  }, []);
  return null;
}
