"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { countInput, dayInput, noteInput, optionalLinkInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { getStudyLogs } from "./queries";
import type { StudyLog } from "./types";

const orEmpty = <Empty>(input: ReturnType<typeof countInput>, empty: Empty) =>
  z.union([z.literal("").transform(() => empty), input]);

const courseInput = z
  .strictObject({
    id: z.uuid().optional(),
    title: z.string().trim().min(1, "Course-এর নাম দিন।").max(120, "নাম ১২০ অক্ষরের মধ্যে লিখুন।"),
    url: optionalLinkInput(),
    lessons_total: orEmpty(countInput(1, 10_000, "মোট lesson পূর্ণ সংখ্যায় লিখুন।"), null),
    lessons_before: orEmpty(countInput(0, 10_000, "আগে কত শেষ হয়েছে, পূর্ণ সংখ্যায় লিখুন।"), 0),
    note: noteInput(),
  })
  .refine(
    (course) => course.lessons_total === null || course.lessons_before <= course.lessons_total,
    "আগে শেষ করা lesson মোটের চেয়ে বেশি হতে পারে না।",
  );
export type CourseInput = z.input<typeof courseInput>;

export async function saveCourse(input: CourseInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = courseInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...course } = parsed.data;
  const supabase = await createClient();
  const { error } = id ? await supabase.from("courses").update(course).eq("id", id) : await supabase.from("courses").insert(course);
  return error ? { error: SAVE_FAILED } : saved();
}

const studyInput = z
  .strictObject({
    id: z.uuid(),
    minutes: orEmpty(countInput(0, 1440, "সময় মিনিটে লিখুন, যেমন 45।"), 0),
    lessons: orEmpty(countInput(0, 1000, "কয়টা lesson, পূর্ণ সংখ্যায় লিখুন।"), 0),
    studied_on: dayInput,
  })
  .refine((study) => study.minutes > 0 || study.lessons > 0, "কত মিনিট পড়লেন বা কয়টা lesson শেষ হলো, একটা অন্তত লিখুন।");

export async function logStudy(input: z.input<typeof studyInput>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = studyInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, minutes, lessons, studied_on } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_study", { course: id, minutes, lessons, on_date: studied_on });
  if (error?.message.includes("more lessons")) return { error: "Course-এ এতগুলো lesson বাকি নেই।" };
  return error ? { error: SAVE_FAILED } : saved();
}

export async function recentStudy(input: { id: string }): Promise<StudyLog[]> {
  await requireAdmin();
  return getStudyLogs(z.uuid().parse(input.id));
}

export async function deleteStudyLog(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("study_logs").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}

export async function archiveCourse(input: { id: string; archived: boolean }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("courses")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteCourse(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("courses").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
