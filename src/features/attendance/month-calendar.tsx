"use client";

import { useState } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { daysInMonth, friendlyDate, monthStart, todayInDhaka, WEEKDAYS, weekdayOf } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import { MarkSlot } from "./mark-slot";
import { StatusIcon } from "./status-icon";
import { type AttendanceRecord, type Place, STATUS_LABELS } from "./types";

type MonthCalendarProps = { place: Place; month: string; records: AttendanceRecord[]; today: string };

/** Tap a day to mark it or to correct it. A dot is a class from the routine that is not marked yet. */
export function MonthCalendar({ place, month, records, today }: MonthCalendarProps) {
  const [day, setDay] = useState<string>();
  const since = todayInDhaka(new Date(place.created_at)); // no dots before the class was added
  const on = (date: string) => records.filter((record) => record.date === date);
  const blanks = weekdayOf(monthStart(month));
  const dates = Array.from(
    { length: Number(daysInMonth(month)) },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  );

  const marked = day ? on(day) : [];
  const sessions = Math.max(place.sessions_per_day, ...marked.map((record) => record.session_no));

  return (
    <>
      <div className="grid grid-cols-7 border-t border-l bg-card">
        {WEEKDAYS.map((name) => (
          <div key={name} className="border-r border-b py-1 text-center text-sm text-muted-foreground">
            {name}
          </div>
        ))}
        {blanks > 0 && <div aria-hidden className="border-r border-b bg-muted/50" style={{ gridColumn: `span ${blanks}` }} />}
        {dates.map((date) => {
          const entries = on(date);
          const waiting =
            entries.length === 0 && date >= since && date <= today && place.weekdays.includes(weekdayOf(date));
          const words = entries.map((entry) => STATUS_LABELS[entry.status]).join(", ");
          return (
            <button
              key={date}
              type="button"
              disabled={date > today}
              onClick={() => setDay(date)}
              aria-label={`${friendlyDate(date, today)}${words ? `, ${words}` : waiting ? ", বাকি" : ""}`}
              className={cn(
                "flex min-h-15 flex-col items-center gap-1 border-r border-b pt-1 disabled:text-muted-foreground disabled:opacity-60",
                date === today && "bg-secondary font-semibold",
              )}
            >
              {toBanglaDigits(Number(date.slice(8)))}
              <span className="flex flex-wrap justify-center gap-0.5">
                {entries.map((entry) => (
                  <StatusIcon key={entry.session_no} status={entry.status} />
                ))}
                {waiting && <span aria-hidden className="mt-1.5 size-1.5 rounded-full bg-input" />}
              </span>
            </button>
          );
        })}
      </div>

      <Sheet open={Boolean(day)} onOpenChange={(open) => !open && setDay(undefined)}>
        {day && (
          <SheetContent title={friendlyDate(day, today)}>
            <div className="mt-4 space-y-5">
              {Array.from({ length: sessions }, (_, i) => (
                <MarkSlot
                  key={i}
                  slot={{
                    place_id: place.id,
                    name: place.name,
                    date: day,
                    session_no: i + 1,
                    sessions,
                    status: marked.find((record) => record.session_no === i + 1)?.status ?? null,
                  }}
                />
              ))}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
