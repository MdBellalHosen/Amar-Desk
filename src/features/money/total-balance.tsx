"use client";

import { Eye, EyeOff } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { saveSettings } from "@/features/settings/actions";
import { Amount } from "./amount";

/** One tap hides every balance. The choice is saved, so it stays hidden next time. */
export function TotalBalance({ minor, hidden }: { minor: number; hidden: boolean }) {
  const [isHidden, setHidden] = useOptimistic(hidden);
  return (
    <div className="flex items-center gap-1">
      <Amount minor={minor} hidden={isHidden} className="text-4xl font-semibold" />
      <button
        type="button"
        aria-pressed={isHidden}
        aria-label="Balance লুকান"
        className="grid size-11 place-items-center rounded-md text-muted-foreground"
        onClick={() =>
          startTransition(async () => {
            setHidden(!isHidden);
            await saveSettings({ hide_balance: !isHidden });
          })
        }
      >
        {isHidden ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
      </button>
    </div>
  );
}
