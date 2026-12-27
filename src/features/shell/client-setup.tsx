"use client";

import { setNonce } from "get-nonce";
import { WifiOff } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

function watchConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Service worker, offline notice, and the nonce that lets a dialog's scroll lock pass the CSP. */
export function ClientSetup({ nonce }: { nonce?: string }) {
  if (typeof window !== "undefined" && nonce) setNonce(nonce);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
        // The app works without it. Only the offline page is missing.
      });
    }
  }, []);

  const online = useSyncExternalStore(
    watchConnection,
    () => navigator.onLine,
    () => true,
  );

  return (
    <div role="status">
      {!online && (
        <p className="fixed inset-x-0 top-0 z-60 flex items-center justify-center gap-2 bg-accent px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-accent-foreground">
          <WifiOff aria-hidden className="size-4.5 shrink-0" />
          Internet নেই। এখন কিছু save হবে না।
        </p>
      )}
    </div>
  );
}
