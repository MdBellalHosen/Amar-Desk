"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSubmit } from "@/components/use-submit";
import type { Project } from "@/features/projects/types";
import { addDays } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { deleteTask, saveTask, type TaskInput } from "./actions";
import { PRIORITIES, REPEATS, type Task } from "./types";

type TaskFormProps = {
  today: string;
  projects: Project[];
  task?: Task;
  /** A new task that starts on this project's board. */
  projectId?: string;
  onDone: () => void;
};

export function TaskForm({ today, projects, task, projectId, onDone }: TaskFormProps) {
  const inProject = task?.project_id ?? projectId ?? "";
  const [dueOn, setDueOn] = useState(task ? (task.due_on ?? "") : projectId ? "" : today);
  const [priority, setPriority] = useState<TaskInput["priority"]>(task ? `${task.priority}` : "2");
  const [subtasks, setSubtasks] = useState(task?.subtasks ?? []);
  const [showMore, setShowMore] = useState(Boolean(task));
  const saving = useSubmit(saveTask, () => {
    toast(task ? "বদল save হয়েছে" : "Task যোগ হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteTask, () => {
    toast("মোছা হয়েছে");
    onDone();
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    saving.submit({
      id: task?.id,
      title: text("title"),
      priority,
      due_on: dueOn,
      due_time: text("due_time"),
      repeat_rule: text("repeat_rule") as TaskInput["repeat_rule"],
      note: text("note"),
      project_id: showMore ? text("project_id") : inProject,
      subtasks,
    });
  }

  const days = [
    { value: today, label: "আজ" },
    { value: addDays(today, 1), label: "আগামীকাল" },
    { value: "", label: "তারিখ ছাড়া" },
  ];

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="কী করতে হবে">
        {(id) => (
          <Input id={id} name="title" required autoFocus={!task} autoComplete="off" maxLength={200} defaultValue={task?.title} />
        )}
      </Field>
      <Choice legend="কবে" name="day" options={days} value={dueOn} onChange={setDueOn} />
      {showMore ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="অন্য তারিখ">
              {(id) => <Input id={id} type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />}
            </Field>
            <Field label="সময়">
              {(id) => (
                <Input
                  id={id}
                  name="due_time"
                  type="time"
                  disabled={!dueOn}
                  defaultValue={task?.due_time?.slice(0, 5) ?? ""}
                />
              )}
            </Field>
          </div>
          <Choice legend="Priority" name="priority" options={PRIORITIES} value={priority} onChange={setPriority} />
          <Field label="বারবার আসবে?">
            {(id) => (
              <Select id={id} name="repeat_rule" disabled={!dueOn} defaultValue={task?.repeat_rule ?? ""}>
                <option value="">না, একবারই</option>
                {Object.entries(REPEATS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {projects.length > 0 && (
            <Field label="Project">
              {(id) => (
                <Select id={id} name="project_id" defaultValue={inProject}>
                  <option value="">কোনোটার নয়</option>
                  {projects
                    .filter((project) => !project.archived_at || project.id === inProject)
                    .map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          )}
          <fieldset>
            <legend className="mb-1.5 font-medium">ছোট ছোট ধাপ</legend>
            <ul className="space-y-2">
              {subtasks.map((item, index) => {
                const change = (next: Partial<typeof item>) =>
                  setSubtasks(subtasks.map((old) => (old.id === item.id ? { ...old, ...next } : old)));
                return (
                  <li key={item.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={(event) => change({ done: event.target.checked })}
                      aria-label={`ধাপ ${toBanglaDigits(index + 1)} শেষ`}
                      className="size-6 shrink-0 accent-primary"
                    />
                    <Input
                      value={item.title}
                      onChange={(event) => change({ title: event.target.value })}
                      aria-label={`ধাপ ${toBanglaDigits(index + 1)}`}
                      autoComplete="off"
                      maxLength={200}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`ধাপ ${toBanglaDigits(index + 1)} বাদ দিন`}
                      onClick={() => setSubtasks(subtasks.filter((old) => old.id !== item.id))}
                    >
                      <X aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3 text-primary"
              onClick={() => setSubtasks([...subtasks, { id: crypto.randomUUID(), title: "", done: false }])}
            >
              <Plus aria-hidden /> ধাপ যোগ করুন
            </Button>
          </fieldset>
          <Field label="Note">
            {(id) => <Textarea id={id} name="note" maxLength={2000} defaultValue={task?.note ?? ""} />}
          </Field>
        </>
      ) : (
        <Button variant="ghost" size="sm" className="-ml-3 text-primary" onClick={() => setShowMore(true)}>
          সময়, priority, repeat, ধাপ
        </Button>
      )}
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || deleting.pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {task && (
        <ConfirmButton
          label="মুছে ফেলুন"
          question={task.repeat_rule ? "এই কাজ আর পরে আসবে না। মুছবেন?" : "এই task মুছবেন?"}
          disabled={saving.pending || deleting.pending}
          onConfirm={() => deleting.submit({ id: task.id })}
        />
      )}
    </form>
  );
}
