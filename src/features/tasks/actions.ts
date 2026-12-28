"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { noteInput, optionalDayInput, optionalIdInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Stage } from "./types";

const taskInput = z
  .strictObject({
    id: z.uuid().optional(),
    title: z.string().trim().min(1, "কী করতে হবে লিখুন।").max(200, "নাম ২০০ অক্ষরের মধ্যে লিখুন।"),
    priority: z.enum(["1", "2", "3"]).transform(Number),
    due_on: optionalDayInput,
    due_time: z
      .string()
      .regex(/^(\d{2}:\d{2}(:\d{2})?)?$/)
      .transform((text) => text || null),
    repeat_rule: z.enum(["", "daily", "weekly", "monthly", "yearly"]).transform((text) => text || null),
    note: noteInput(2000, "২০০০"),
    project_id: optionalIdInput.optional(), // left out by the AI: it knows no projects
    subtasks: z
      .array(z.strictObject({ id: z.string().max(40), title: z.string().trim().max(200), done: z.boolean() }))
      .max(50)
      .transform((items) => items.filter((item) => item.title)),
  })
  .refine((task) => task.due_on || !task.repeat_rule, "বারবার আসবে এমন কাজে প্রথম তারিখটা দিতে হবে।")
  .transform((task) => ({ ...task, due_time: task.due_on ? task.due_time : null }));

export type TaskInput = z.input<typeof taskInput>;

export async function saveTask(input: TaskInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = taskInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...task } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("tasks").update(task).eq("id", id)
    : await supabase.from("tasks").insert(task);
  return error ? { error: SAVE_FAILED } : saved();
}

export async function setTaskDone(input: { id: string; done: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc(input.done ? "complete_task" : "reopen_task", {
    task_id: z.uuid().parse(input.id),
  });
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteTask(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: "মোছা যায়নি। আবার চেষ্টা করুন।" } : saved();
}

export async function moveTask(input: { id: string; stage: Stage }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("move_task", {
    task_id: z.uuid().parse(input.id),
    stage: z.enum(["todo", "doing", "done"]).parse(input.stage),
  });
  return error ? { error: SAVE_FAILED } : saved();
}
