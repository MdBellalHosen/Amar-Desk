"use client";

import { type MouseEvent, useState } from "react";
import { Choice } from "@/components/choice";
import { addDays, friendlyDate, monthName, monthOf, shortMonth, WEEKDAYS, weekdayOf } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import { type Habit, type HabitDay, heatmapStart, WEEKS } from "./types";

/** One colour, from faint to full. In the dark theme the same mix goes from dark to light. */
const LEVELS = ["bg-muted", "bg-primary/30", "bg-primary/55", "bg-primary/80", "bg-primary"];
const levelOf = (share: number) => (share <= 0 ? 0 : share >= 1 ? 4 : Math.min(3, Math.floor(share * 3) + 1));

/** The last weeks as squares: one column a week, Sunday on top. A tap says a day in words (PRD M07). */
export function Heatmap({ habits, days, today }: { habits: Habit[]; days: HabitDay[]; today: string }) {
  const [chosen, setChosen] = useState("");
  const [picked, setPicked] = useState(today);
  const shown = chosen ? habits.filter((habit) => habit.id === chosen) : habits;
  const ids = new Set(shown.map((habit) => habit.id));
  const doneOn = new Map(days.map(({ day, habit_ids }) => [day, habit_ids.filter((id) => ids.has(id)).length]));

  const start = heatmapStart(today);
  const dates = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const weeks = Array.from({ length: WEEKS }, (_, i) => dates[i * 7]);
  const months = [...new Set(dates.filter((date) => date <= today).map(monthOf))];
  const inMonth = (month: string) => dates.filter((date) => monthOf(date) === month && (doneOn.get(date) ?? 0) > 0).length;

  const count = doneOn.get(picked) ?? 0;
  const inWords =
    count === 0
      ? "কিছু হয়নি"
      : shown.length === 1
        ? "হয়েছে"
        : `${toBanglaDigits(shown.length)}টার মধ্যে ${toBanglaDigits(count)}টা হয়েছে`;

  function pick(event: MouseEvent<HTMLElement>) {
    const date = (event.target as HTMLElement).dataset.date;
    if (date) setPicked(date);
  }

  return (
    <div>
      {habits.length > 1 && (
        <Choice
          legend="Habit"
          hideLegend
          name="heatmap"
          layout="wrap"
          options={[{ value: "", label: "সব" }, ...habits.map(({ id, name }) => ({ value: id, label: name }))]}
          value={chosen}
          onChange={setChosen}
          className="mb-4"
        />
      )}
      <div
        role="img"
        aria-label={`গত ${toBanglaDigits(WEEKS)} সপ্তাহের প্রতিটি দিন। ${months.map((month) => `${monthName(month)}: ${toBanglaDigits(inMonth(month))} দিন`).join(", ")}`}
        className="flex max-w-lg gap-1.5"
      >
        <div className="grid grid-rows-7 gap-0.5 pt-6 text-[11px] leading-none text-muted-foreground">
          {WEEKDAYS.map((name, i) => (
            <span key={name} className="flex items-center">
              {i % 2 === 1 ? name : ""}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="grid h-6 text-[11px] text-muted-foreground" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}>
            {weeks.map((week, i) => (
              <span key={week} className="overflow-visible whitespace-nowrap">
                {/* A name only where a month begins, and not squeezed into the last column. */}
                {i < WEEKS - 1 && (i === 0 ? monthOf(week) === monthOf(weeks[2]) : monthOf(week) !== monthOf(weeks[i - 1])) && shortMonth(week)}
              </span>
            ))}
          </div>
          <div
            onClick={pick}
            className="grid grid-flow-col gap-0.5"
            style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))`, gridTemplateRows: "repeat(7, auto)" }}
          >
            {dates.map((date) => (
              <span
                key={date}
                data-date={date <= today ? date : undefined}
                title={date <= today ? friendlyDate(date, today) : undefined}
                className={cn(
                  "aspect-square rounded-[3px]",
                  date > today ? "invisible" : LEVELS[levelOf((doneOn.get(date) ?? 0) / Math.max(1, shown.length))],
                  date === picked && "outline-2 outline-offset-1 outline-foreground",
                )}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex max-w-lg flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p aria-live="polite">
          <span className="font-medium">
            {friendlyDate(picked, today)}, {WEEKDAYS[weekdayOf(picked)]}:
          </span>{" "}
          {inWords}
        </p>
        <p aria-hidden className="flex items-center gap-1 text-muted-foreground">
          কম
          {LEVELS.map((level) => (
            <span key={level} className={cn("size-3 rounded-[3px]", level)} />
          ))}
          বেশি
        </p>
      </div>
      <details className="mt-1">
        <summary className="min-h-11 content-center text-sm text-muted-foreground">সংখ্যায় দেখুন</summary>
        <table className="w-full max-w-lg text-left tabular-nums">
          <thead>
            <tr>
              <th scope="col" className="py-1.5 pr-3 text-sm font-medium text-muted-foreground">
                মাস
              </th>
              <th scope="col" className="py-1.5 text-sm font-medium text-muted-foreground">
                কত দিন হয়েছে
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month} className="border-t">
                <td className="py-1.5 pr-3">{monthName(month)}</td>
                <td className="py-1.5">{toBanglaDigits(inMonth(month))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
