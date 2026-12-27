"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { isDate } from "@/lib/dates";
import { type ActionResult, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

function done(): ActionResult {
  revalidatePath("/", "layout");
  return {};
}

const emptyToNull = (text: string) => text || null;

const taskInput = z
  .strictObject({
    id: z.uuid().optional(),
    title: z.string().trim().min(1, "কী করতে হবে লিখুন।").max(200, "নাম ২০০ অক্ষরের মধ্যে লিখুন।"),
    priority: z.enum(["1", "2", "3"]).transform(Number),
    due_on: z.string().transform(emptyToNull).refine((text) => text === null || isDate(text), "তারিখ ঠিক করে দিন।"),
    due_time: z
      .string()
      .regex(/^(\d{2}:\d{2}(:\d{2})?)?$/)
      .transform(emptyToNull),
    repeat_rule: z.enum(["", "daily", "weekly", "monthly", "yearly"]).transform(emptyToNull),
    note: z.string().trim().max(2000, "Note ২০০০ অক্ষরের মধ্যে লিখুন।").transform(emptyToNull),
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
  return error ? { error: SAVE_FAILED } : done();
}

export async function setTaskDone(input: { id: string; done: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc(input.done ? "complete_task" : "reopen_task", {
    task_id: z.uuid().parse(input.id),
  });
  return error ? { error: SAVE_FAILED } : done();
}

export async function deleteTask(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: "মোছা যায়নি। আবার চেষ্টা করুন।" } : done();
}
