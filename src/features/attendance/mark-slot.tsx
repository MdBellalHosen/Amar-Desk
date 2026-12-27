"use client";

import { startTransition, useOptimistic } from "react";
import { toast } from "@/components/toast";
import { type Status, STATUSES } from "@/lib/attendance";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import { markAttendance } from "./actions";
import { StatusIcon } from "./status-icon";
import { type Slot, STATUS_LABELS } from "./types";

/** Five buttons for one class. Tapping the chosen one again takes the mark away. */
export function MarkSlot({ slot, label }: { slot: Slot; label?: string }) {
  const [status, setStatus] = useOptimistic(slot.status);
  const title = label ?? (slot.sessions > 1 ? `${slot.name}, session ${toBanglaDigits(slot.session_no)}` : slot.name);

  function mark(tapped: Status) {
    const next = tapped === status ? null : tapped;
    startTransition(async () => {
      setStatus(next);
      const { place_id, date, session_no } = slot;
      const result = await markAttendance({ place_id, date, session_no, status: next }).catch(() => ({ error: "failed" }));
      if (result.error) toast("Save হয়নি। Internet দেখে আবার চেষ্টা করুন।");
    });
  }

  return (
    <div role="group" aria-label={title}>
      <p className="mb-1.5 font-medium">{title}</p>
      <div className="grid grid-cols-5 gap-1">
        {STATUSES.map((value) => {
          const chosen = status === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={chosen}
              onClick={() => mark(value)}
              className={cn(
                "flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-md border bg-card text-[13px] leading-tight transition-colors",
                chosen && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <StatusIcon status={value} plain={chosen} />
              {STATUS_LABELS[value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
