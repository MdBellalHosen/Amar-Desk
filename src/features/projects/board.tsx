"use client";

import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { type DragEvent, startTransition, useOptimistic, useState } from "react";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { moveTask } from "@/features/tasks/actions";
import { TaskForm } from "@/features/tasks/task-form";
import { type Stage, STAGES, stageOf, type Task } from "@/features/tasks/types";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import type { Project, ProjectCounts } from "./types";

type BoardProps = { project: Project; projects: Project[]; tasks: Task[]; counts: ProjectCounts; today: string };

const ORDER = ["todo", "doing", "done"] as const;
const EMPTY = { todo: "নতুন কাজ এখানে আসবে।", doing: "এখন কিছু চলছে না।", done: "শেষ করা কাজ এখানে জমবে।" };

/** Three lists on top of each other on a phone, side by side on a wide screen. Buttons move a task; a mouse can drag it too. */
export function Board({ project, projects, tasks, counts, today }: BoardProps) {
  const [opened, setOpened] = useState<Task | "new">();
  const [over, setOver] = useState<Stage>();
  const [moved, showMoved] = useOptimistic<Record<string, Stage>, { id: string; stage: Stage }>({}, (now, { id, stage }) => ({
    ...now,
    [id]: stage,
  }));
  const placed = tasks.map((task) => ({ task, stage: moved[task.id] ?? stageOf(task) }));
  const close = () => setOpened(undefined);

  function move(task: Task, from: Stage, to: Stage) {
    if (from === to) return;
    startTransition(async () => {
      showMoved({ id: task.id, stage: to });
      const result = await moveTask({ id: task.id, stage: to }).catch(() => ({ error: "Server-এ পৌঁছানো যাচ্ছে না।" }));
      if (result.error) toast(result.error);
      else if (to === "done") toast(task.repeat_rule ? "শেষ, পরেরটা Todo-তে আছে" : "শেষ হয়েছে", () => move(task, to, from));
    });
  }

  return (
    <div className="grid items-start gap-7 md:grid-cols-3 md:gap-4">
      {ORDER.map((stage) => {
        const cards = placed.filter((item) => item.stage === stage).map((item) => item.task);
        const older = stage === "done" ? counts.done - tasks.filter((task) => stageOf(task) === "done").length : 0;
        return (
          <section
            key={stage}
            aria-labelledby={stage}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(stage);
            }}
            onDragLeave={() => setOver(undefined)}
            onDrop={(event: DragEvent) => {
              event.preventDefault();
              setOver(undefined);
              const dropped = placed.find(({ task }) => task.id === event.dataTransfer.getData("text/plain"));
              if (dropped) move(dropped.task, dropped.stage, stage);
            }}
            className={cn("rounded-md outline-offset-4", over === stage && "outline-2 outline-primary outline-dashed")}
          >
            <h2 id={stage} className="mb-2 flex items-baseline gap-2 px-4 text-xl font-semibold md:px-0">
              {STAGES[stage]}
              <span className="text-base font-normal text-muted-foreground">{toBanglaDigits(cards.length + older)}</span>
            </h2>
            <ul className="divide-y border-y bg-card md:rounded-md md:border-x">
              {cards.map((task) => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
                  className="px-4 pt-3 pb-1 md:px-3"
                >
                  <button type="button" onClick={() => setOpened(task)} className="block min-h-8 w-full text-left">
                    <span className={cn(stage === "done" && "text-muted-foreground line-through")}>{task.title}</span>
                    {task.priority === 1 && stage !== "done" && (
                      <span className="text-sm font-medium text-destructive"> জরুরি</span>
                    )}
                    {task.due_on && stage !== "done" && (
                      <span className={cn("block text-sm", task.due_on < today ? "text-destructive" : "text-muted-foreground")}>
                        {friendlyDate(task.due_on, today)}
                      </span>
                    )}
                  </button>
                  <div className="-mx-2 flex justify-between">
                    {stage === "todo" ? <span /> : <MoveButton task={task} from={stage} to={stage === "done" ? "doing" : "todo"} onMove={move} />}
                    {stage !== "done" && <MoveButton task={task} from={stage} to={stage === "todo" ? "doing" : "done"} onMove={move} />}
                  </div>
                </li>
              ))}
              {cards.length === 0 && <li className="px-4 py-3 text-muted-foreground md:px-3">{EMPTY[stage]}</li>}
              {older > 0 && (
                <li className="px-4 py-3 text-sm text-muted-foreground md:px-3">আগের আরও {toBanglaDigits(older)}টা আছে।</li>
              )}
              {stage === "todo" && !project.archived_at && (
                <li>
                  <button
                    type="button"
                    onClick={() => setOpened("new")}
                    className="flex min-h-12 w-full items-center gap-2 px-4 font-medium text-primary md:px-3"
                  >
                    <Plus aria-hidden className="size-5" /> কাজ যোগ করুন
                  </button>
                </li>
              )}
            </ul>
          </section>
        );
      })}
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened === "new" ? "নতুন কাজ" : "Task বদলান"}>
            <div className="mt-4">
              <TaskForm
                today={today}
                projects={projects}
                projectId={project.id}
                task={opened === "new" ? undefined : opened}
                onDone={close}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
}

type MoveButtonProps = { task: Task; from: Stage; to: Stage; onMove: (task: Task, from: Stage, to: Stage) => void };

function MoveButton({ task, from, to, onMove }: MoveButtonProps) {
  const back = ORDER.indexOf(to) < ORDER.indexOf(from);
  const Icon = to === "done" ? Check : back ? ArrowLeft : ArrowRight;
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`${task.title}: ${STAGES[to]}-এ নিন`}
      className={cn("px-2", back ? "text-muted-foreground" : "text-primary")}
      onClick={() => onMove(task, from, to)}
    >
      {back && <Icon aria-hidden />}
      {STAGES[to]}
      {!back && <Icon aria-hidden />}
    </Button>
  );
}
