"use client";

import { Check } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Choice } from "@/components/choice";
import { Field } from "@/components/field";
import { FormButtons, formText } from "@/components/form-parts";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { addDays, friendlyDate, WEEKDAYS, weekdayOf } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { archiveHabit, deleteHabit, saveHabit, setHabitDone } from "./actions";
import { type Frequency, type Habit, type HabitDay, habitText } from "./types";

const FREQUENCIES = [
  { value: "daily", label: "প্রতিদিন" },
  { value: "weekly", label: "সপ্তাহে কয়েকবার" },
] as const;

type HabitListProps = { habits: Habit[]; days: HabitDay[]; today: string };

/** The ticks change under the finger, and go back if the server says no. */
function useTicks(days: HabitDay[]) {
  const [changed, change] = useOptimistic<Record<string, boolean>, { key: string; done: boolean }>({}, (now, { key, done }) => ({
    ...now,
    [key]: done,
  }));
  const isDone = (id: string, date: string) =>
    changed[`${id}/${date}`] ?? days.some(({ day, habit_ids }) => day === date && habit_ids.includes(id));
  function toggle(id: string, date: string) {
    const done = !isDone(id, date);
    startTransition(async () => {
      change({ key: `${id}/${date}`, done });
      const result = await setHabitDone({ id, date, done }).catch(() => ({ error: "Server-এ পৌঁছানো যাচ্ছে না।" }));
      if (result.error) toast(result.error);
    });
  }
  return { isDone, toggle };
}

/** Each habit with its last seven days, today at the end. */
export function HabitList({ habits, days, today }: HabitListProps) {
  const [opened, setOpened] = useState<Habit>();
  const { isDone, toggle } = useTicks(days);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="divide-y border-y bg-card md:rounded-md md:border-x">
        {habits.map((habit) => (
          <li key={habit.id} className="px-4 pt-3 pb-3.5">
            <button type="button" onClick={() => setOpened(habit)} className="block min-h-11 w-full text-left">
              <span className="block truncate font-medium">{habit.name}</span>
              <span className="block text-sm text-muted-foreground">{habitText(habit, days, today)}</span>
            </button>
            {!habit.archived_at && (
              <div className="mt-2 grid grid-cols-7">
                {week.map((date) => {
                  const done = isDone(habit.id, date);
                  return (
                    <button
                      key={date}
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      aria-label={`${habit.name}, ${friendlyDate(date, today)}`}
                      onClick={() => toggle(habit.id, date)}
                      className="flex min-h-14 flex-col items-center gap-1"
                    >
                      <span className={cn("text-sm text-muted-foreground", date === today && "font-semibold text-foreground")}>
                        {WEEKDAYS[weekdayOf(date)]}
                      </span>
                      <Tick done={done} />
                    </button>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.name}>
            <div className="mt-4">
              <HabitForm habit={opened} onDone={close} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

/** For Home: one tap each, only for today. */
export function TodayHabits({ habits, days, today }: HabitListProps) {
  const { isDone, toggle } = useTicks(days);
  return (
    <ul className="khata">
      {habits.map((habit) => {
        const done = isDone(habit.id, today);
        return (
          <li key={habit.id}>
            <Tick done={done} />
            <button
              type="button"
              role="checkbox"
              aria-checked={done}
              aria-label={habit.name}
              onClick={() => toggle(habit.id, today)}
              className="h-full w-full text-left"
            >
              <span className="block truncate">{habit.name}</span>
              <span className="block text-sm text-muted-foreground">{habitText(habit, days, today)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const Tick = ({ done }: { done: boolean }) => (
  <span
    aria-hidden
    className={cn("grid size-7 place-items-center rounded-full border-2 border-input transition-colors duration-200", done && "border-primary bg-primary")}
  >
    <Check strokeWidth={3} className={cn("size-4 scale-0 text-primary-foreground transition-transform duration-200", done && "scale-100")} />
  </span>
);

export const AddHabit = () => (
  <AddSheet label="Habit যোগ করুন" title="নতুন habit">
    {(close) => <HabitForm onDone={close} />}
  </AddSheet>
);

function HabitForm({ habit, onDone }: { habit?: Habit; onDone: () => void }) {
  const [frequency, setFrequency] = useState<Frequency>(habit?.frequency ?? "daily");
  const saving = useSubmit(saveHabit, () => {
    toast(habit ? "বদল save হয়েছে" : "Habit যোগ হয়েছে");
    onDone();
  });
  const archiving = useSubmit(archiveHabit, onDone);
  const deleting = useSubmit(deleteHabit, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        saving.submit({ id: habit?.id, name: text("name"), frequency, times_per_week: frequency === "weekly" ? text("times") : "1" });
      }}
    >
      <Field label="কোন অভ্যাস">
        {(id) => (
          <Input id={id} name="name" required maxLength={60} autoComplete="off" autoFocus={!habit} defaultValue={habit?.name} placeholder="যেমন ৩০ মিনিট হাঁটা" />
        )}
      </Field>
      <Choice legend="কত ঘন ঘন" name="frequency" options={FREQUENCIES} value={frequency} onChange={setFrequency} />
      {frequency === "weekly" && (
        <Field label="সপ্তাহে কতবার" hint="সপ্তাহ শুরু রবিবারে।">
          {(id) => <Input id={id} name="times" required inputMode="numeric" autoComplete="off" defaultValue={habit?.times_per_week ?? 3} />}
        </Field>
      )}
      <FormButtons
        saving={saving}
        remove={
          habit && {
            ...deleting,
            label: "Habit মুছুন",
            question: "এতদিনের সব টিক-ও মুছে যাবে। শুধু থামাতে চাইলে তুলে রাখুন। মুছবেন?",
            onConfirm: () => deleting.submit({ id: habit.id }),
          }
        }
      />
      {habit && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={archiving.pending}
          onClick={() => archiving.submit({ id: habit.id, archived: !habit.archived_at })}
        >
          {habit.archived_at ? "আবার শুরু করুন" : "তুলে রাখুন"}
        </Button>
      )}
    </form>
  );
}
