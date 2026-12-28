"use client";

import { Check, Repeat } from "lucide-react";
import { type PointerEvent, useRef, useState, useTransition } from "react";
import { toast } from "@/components/toast";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { Project } from "@/features/projects/types";
import { clockText, friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import { setTaskDone } from "./actions";
import { TaskForm } from "./task-form";
import { REPEATS, type Task } from "./types";

type TaskListProps = { tasks: Task[]; projects: Project[]; today: string };

export function TaskList({ tasks, projects, today }: TaskListProps) {
  const [opened, setOpened] = useState<Task>();
  return (
    <>
      <ul className="khata overflow-hidden">
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            project={projects.find((project) => project.id === task.project_id)?.name}
            today={today}
            onOpen={() => setOpened(task)}
          />
        ))}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        {opened && (
          <SheetContent title="Task বদলান">
            <div className="mt-4">
              <TaskForm today={today} projects={projects} task={opened} onDone={() => setOpened(undefined)} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

const SWIPE_TO_FINISH = 96;

type TaskRowProps = { task: Task; project?: string; today: string; onOpen: () => void };

function TaskRow({ task, project, today, onOpen }: TaskRowProps) {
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
    task.due_time && clockText(task.due_time),
    project,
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
          <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            {details.map((text, i) => (
              <span key={String(text)} className={cn(late && i === 0 && "text-destructive")}>
                {text}
              </span>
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
