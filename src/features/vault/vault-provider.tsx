"use client";

import { createContext, type ReactNode, use, useEffect, useState } from "react";

export const LOCK_AFTER_MS = 5 * 60 * 1000;

type Vault = {
  /** The open Vault Key, or null while the vault is locked. It lives only here, in memory. */
  key: CryptoKey | null;
  open: (key: CryptoKey) => void;
  lock: () => void;
};
const VaultContext = createContext<Vault | null>(null);

export function useVault(): Vault {
  const vault = use(VaultContext);
  if (!vault) throw new Error("useVault needs VaultProvider");
  return vault;
}

/** Locks after 5 minutes without a touch, and at once when the app goes to the background (PRD M03). */
export function VaultProvider({ children }: { children: ReactNode }) {
  const [key, setKey] = useState<CryptoKey | null>(null);

  useEffect(() => {
    if (!key) return;
    const lock = () => setKey(null);
    let lastUse = Date.now();
    const touch = () => {
      lastUse = Date.now();
    };
    const timer = setInterval(() => {
      if (Date.now() - lastUse >= LOCK_AFTER_MS) lock();
    }, 5000);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") lock();
    };

    const uses = ["pointerdown", "keydown", "scroll"] as const;
    for (const event of uses) window.addEventListener(event, touch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", lock);
    return () => {
      clearInterval(timer);
      for (const event of uses) window.removeEventListener(event, touch, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", lock);
    };
  }, [key]);

  return <VaultContext value={{ key, open: setKey, lock: () => setKey(null) }}>{children}</VaultContext>;
}
