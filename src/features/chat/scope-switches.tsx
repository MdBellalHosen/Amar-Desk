"use client";

import { startTransition, useOptimistic } from "react";
import { toast } from "@/components/toast";
import { saveScopes } from "./actions";
import { SCOPE_KEYS, SCOPES, type Scope } from "./scopes";

export function ScopeSwitches({ scopes: saved }: { scopes: Scope[] }) {
  const [scopes, setScopes] = useOptimistic(saved);

  function change(scope: Scope, on: boolean) {
    const next = SCOPE_KEYS.filter((key) => (key === scope ? on : scopes.includes(key)));
    startTransition(async () => {
      setScopes(next);
      const result = await saveScopes({ scopes: next }).catch(() => ({ error: "failed" }));
      if (result.error) toast("Save হয়নি। Internet দেখে আবার চেষ্টা করুন।");
    });
  }

  return (
    <ul className="divide-y border-y bg-card">
      {SCOPE_KEYS.map((key) => (
        <li key={key}>
          <label className="flex min-h-14 items-center gap-4 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{SCOPES[key].name}</span>
              <span className="block text-sm text-muted-foreground">{SCOPES[key].sends}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={SCOPES[key].name}
              checked={scopes.includes(key)}
              onChange={(event) => change(key, event.target.checked)}
              className="relative h-7 w-12 shrink-0 appearance-none rounded-full border border-input bg-muted transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-5.5 before:rounded-full before:bg-muted-foreground before:transition-transform checked:border-primary checked:bg-primary checked:before:translate-x-5 checked:before:bg-primary-foreground"
            />
          </label>
        </li>
      ))}
    </ul>
  );
}
