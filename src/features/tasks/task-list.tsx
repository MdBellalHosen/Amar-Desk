"use client";

import { Check, Repeat } from "lucide-react";
import { type PointerEvent, useRef, useState, useTransition } from "react";
import { toast } from "@/components/toast";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import { setTaskDone } from "./actions";
import { TaskForm } from "./task-form";
import { REPEATS, type Task } from "./types";

export function TaskList({ tasks, today }: { tasks: Task[]; today: string }) {
  const [opened, setOpened] = useState<Task>();
  return (
    <>
      <ul className="khata overflow-hidden">
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} today={today} onOpen={() => setOpened(task)} />
        ))}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title="Task বদলান">
            <div className="mt-4">
              <TaskForm today={today} task={opened} onDone={() => setOpened(undefined)} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

const SWIPE_TO_FINISH = 96;

function TaskRow({ task, today, onOpen }: { task: Task; today: string; onOpen: () => void }) {
  const [pending, startTransition] = useTransition();
  const [ticked, setTicked] = useState(false);
  const done = task.done_at !== null;
  const showsTick = done !== ticked; // a tap on a finished task takes its tick away
  const late = !done && task.due_on !== null && task.due_on < today;

  function toggle() {
    if (pending || ticked) return;
    setTicked(true);
    startTransition(async () => {
      const result = await setTaskDone({ id: task.id, done: !done }).catch(() => ({ error: "failed" }));
      if (result.error) {
        setTicked(false);
        toast("Save হয়নি। Internet দেখে আবার চেষ্টা করুন।");
      } else if (!done) {
        toast(task.repeat_rule ? "শেষ, পরেরটা তালিকায় আছে" : "শেষ হয়েছে", () => {
          void setTaskDone({ id: task.id, done: false });
        });
      }
    });
  }

  // Swipe right to finish. touch-action: pan-y leaves up and down scrolling to the browser.
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [shift, setShift] = useState(0);
  const swipe = {
    onPointerDown(event: PointerEvent) {
      swiped.current = false;
      if (event.pointerType !== "mouse") start.current = { x: event.clientX, y: event.clientY };
    },
    onPointerMove(event: PointerEvent) {
      if (!start.current) return;
      const x = event.clientX - start.current.x;
      const y = Math.abs(event.clientY - start.current.y);
      if (x > 8 && x > y) swiped.current = true;
      if (swiped.current) setShift(Math.max(0, Math.min(x, SWIPE_TO_FINISH + 24)));
    },
    onPointerUp() {
      if (start.current && shift >= SWIPE_TO_FINISH) toggle();
      start.current = null;
      setShift(0);
    },
    onPointerCancel() {
      start.current = null;
      setShift(0);
    },
  };

  const details = [
    task.due_on && friendlyDate(task.due_on, today),
    task.due_time && toBanglaDigits(clock(task.due_time)),
    task.subtasks.length > 0 &&
      `ধাপ ${toBanglaDigits(task.subtasks.filter((item) => item.done).length)}/${toBanglaDigits(task.subtasks.length)}`,
  ].filter(Boolean);

  return (
    <li
      {...swipe}
      className={cn("touch-pan-y transition-transform duration-200", shift > 0 && "transition-none")}
      style={{ transform: shift ? `translateX(${shift}px)` : undefined }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={showsTick}
        aria-label={task.title}
        onClick={toggle}
        className="grid size-11 place-items-center"
      >
        <span
          className={cn(
            "grid size-6 place-items-center rounded-full border-2 transition-colors duration-200",
            task.priority === 1 ? "border-destructive" : "border-input",
            (showsTick || shift >= SWIPE_TO_FINISH) && "border-primary bg-primary",
          )}
        >
          <Check
            aria-hidden
            strokeWidth={3}
            className={cn(
              "size-4 scale-0 text-primary-foreground transition-transform duration-200",
              (showsTick || shift >= SWIPE_TO_FINISH) && "scale-100",
            )}
          />
        </span>
      </button>
      <button
        type="button"
        onClick={() => !swiped.current && onOpen()}
        className="h-full w-full text-left"
      >
        <span className={cn("block", showsTick && "text-muted-foreground line-through")}>
          {task.title}
          {task.priority === 1 && !done && <span className="text-sm font-medium text-destructive"> জরুরি</span>}
        </span>
        {(details.length > 0 || task.repeat_rule) && (
          <span className={cn("flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground", late && "text-destructive")}>
            {details.map((text) => (
              <span key={String(text)}>{text}</span>
            ))}
            {task.repeat_rule && (
              <span className="inline-flex items-center gap-1">
                <Repeat aria-hidden className="size-3.5" />
                {REPEATS[task.repeat_rule]}
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  );
}

/** "17:05:00" gives "5:05 PM". */
function clock(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
