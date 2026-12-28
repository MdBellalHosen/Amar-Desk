"use client";

import {
  Cake,
  CalendarClock,
  FileText,
  GraduationCap,
  HandCoins,
  ListChecks,
  type LucideIcon,
  ReceiptText,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { clockText, daysInMonth, friendlyDate, monthOf, monthStart, WEEKDAYS, weekdayName, weekdayOf } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import { type CalendarEvent, type EventKind, inOrder } from "./types";

const KINDS: Record<EventKind, { name: string; icon: LucideIcon; href: (id: string) => string }> = {
  class: { name: "Class", icon: GraduationCap, href: (id) => `/attendance/${id}` },
  task: { name: "কাজ", icon: ListChecks, href: () => "/tasks" },
  bill: { name: "Bill", icon: ReceiptText, href: () => "/bills" },
  loan: { name: "দেনা-পাওনা", icon: HandCoins, href: () => "/loans" },
  expiry: { name: "মেয়াদ", icon: CalendarClock, href: () => "/expiry" },
  document: { name: "Document-এর মেয়াদ", icon: FileText, href: (id) => `/documents/${id}` },
  birthday: { name: "জন্মদিন", icon: Cake, href: () => "/contacts" },
  goal: { name: "লক্ষ্যের শেষ দিন", icon: Target, href: () => "/goals" },
};
const MARKS = ["birthday", "task", "bill", "loan", "expiry", "document", "goal"] as const;

type CalendarViewProps = { month: string; events: CalendarEvent[]; today: string };

/** A month at a glance. The day that is picked shows its list below, today first. */
export function CalendarView({ month, events, today }: CalendarViewProps) {
  const [day, setDay] = useState(monthOf(today) === month ? today : monthStart(month));
  const on = (date: string) => events.filter((event) => event.happens_on === date);
  const blanks = weekdayOf(monthStart(month));
  const dates = Array.from({ length: Number(daysInMonth(month)) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const list = on(day).sort(inOrder);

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
          const marks = MARKS.filter((kind) => entries.some((event) => event.kind === kind));
          const count = entries.length > 0 ? `, ${toBanglaDigits(entries.length)}টা` : "";
          return (
            <button
              key={date}
              type="button"
              onClick={() => setDay(date)}
              aria-pressed={date === day}
              aria-label={`${friendlyDate(date, today)}${count}`}
              className={cn(
                "flex min-h-15 flex-col items-center gap-0.5 border-r border-b pt-1 transition-colors md:min-h-18",
                date === today && "font-semibold text-primary",
                date === day && "bg-secondary",
              )}
            >
              <span className={cn("grid size-7 place-items-center rounded-full", date === today && "bg-primary text-primary-foreground")}>
                {toBanglaDigits(Number(date.slice(8)))}
              </span>
              <span aria-hidden className="flex flex-wrap items-center justify-center gap-0.5">
                {marks.map((kind) => {
                  const Icon = KINDS[kind].icon;
                  const finished = entries.every((event) => event.kind !== kind || event.done);
                  return <Icon key={kind} className={cn("size-3.5", finished ? "text-input" : "text-primary")} />;
                })}
                {entries.some((event) => event.kind === "class") && <span className="size-1.5 rounded-full bg-input" />}
              </span>
            </button>
          );
        })}
      </div>

      <section aria-label={friendlyDate(day, today)} aria-live="polite" className="mt-6">
        <h3 className="mb-2 px-4 text-xl font-semibold md:px-0">
          {friendlyDate(day, today)} <span className="font-normal text-muted-foreground">{weekdayName(day)}</span>
        </h3>
        {list.length === 0 && <p className="px-4 text-muted-foreground md:px-0">এই দিনে কিছু নেই।</p>}
        {list.length > 0 && (
          <ul className="khata">
            {list.map((event, i) => {
              const { name, icon: Icon, href } = KINDS[event.kind];
              return (
                <li key={`${event.kind}-${event.id}-${i}`}>
                  <Icon aria-hidden className={cn("size-5", event.done ? "text-muted-foreground" : "text-primary")} />
                  <Link href={href(event.id)}>
                    <span className={cn("block truncate", event.done && "text-muted-foreground line-through")}>
                      {event.title ?? "Locked document"}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {[
                        event.at_time && clockText(event.at_time),
                        name,
                        event.amount_minor !== null && formatTaka(event.amount_minor),
                        event.done && "শেষ",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ul aria-label="চিহ্নের অর্থ" className="mt-6 flex flex-wrap gap-x-4 gap-y-1 px-4 text-sm text-muted-foreground md:px-0">
        {MARKS.map((kind) => {
          const { name, icon: Icon } = KINDS[kind];
          return (
            <li key={kind} className="flex items-center gap-1.5">
              <Icon aria-hidden className="size-3.5 text-primary" /> {name}
            </li>
          );
        })}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-1.5 rounded-full bg-input" /> Class
        </li>
      </ul>
    </>
  );
}
