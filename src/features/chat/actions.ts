"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/features/activity/log";
import { markAttendance } from "@/features/attendance/actions";
import { payBill } from "@/features/bills/actions";
import { saveEntry } from "@/features/money/actions";
import { saveTask, setTaskDone } from "@/features/tasks/actions";
import { requireAdmin } from "@/lib/auth/session";
import { takaInput } from "@/lib/money";
import { type ActionResult, rows, SAVE_FAILED } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { SCOPE_KEYS, type Scope } from "./scopes";
import type { ProposalPayload } from "./types";

/** The same actions as the forms, with the same checks. The AI has no way of its own to write. */
function save(payload: ProposalPayload): Promise<ActionResult> {
  switch (payload.kind) {
    case "entry":
      return saveEntry({
        kind: payload.type,
        amount: takaInput(payload.amount_minor),
        account_id: payload.account_id,
        category_id: payload.category_id ?? "",
        occurred_on: payload.occurred_on,
        note: payload.note ?? "",
      });
    case "attendance":
      return markAttendance({
        place_id: payload.place_id,
        date: payload.date,
        session_no: payload.session_no,
        status: payload.status,
      });
    case "task":
      return saveTask({
        title: payload.title,
        priority: "2",
        due_on: payload.due_on ?? "",
        due_time: payload.due_time ?? "",
        repeat_rule: payload.repeat_rule ?? "",
        note: "",
        subtasks: [],
      });
    case "task_done":
      return setTaskDone({ id: payload.task_id, done: true });
    case "bill_paid":
      return payBill({
        id: payload.bill_id,
        due: payload.due,
        amount: takaInput(payload.amount_minor),
        account_id: payload.account_id,
        paid_on: payload.paid_on,
      });
  }
}

/** Saves what the card showed: it is read from the database, not from the page. */
export async function confirmProposal(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const id = z.uuid().parse(input.id);
  const supabase = await createClient();
  // First to change "waiting" wins, so a double tap or a second device saves nothing twice.
  const [taken] = await rows<{ payload: ProposalPayload }>(
    supabase.from("chat_proposals").update({ status: "saved" }).eq("id", id).eq("status", "waiting").select("payload"),
  );
  if (!taken) return { error: "এটা আগেই save বা বাদ হয়ে গেছে।" };
  const result = await save(taken.payload).catch(() => ({ error: SAVE_FAILED }));
  if (result.error) await supabase.from("chat_proposals").update({ status: "waiting" }).eq("id", id);
  return result;
}

export async function dismissProposal(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("chat_proposals")
    .update({ status: "dismissed" })
    .eq("id", z.uuid().parse(input.id))
    .eq("status", "waiting");
  return error ? { error: SAVE_FAILED } : {};
}

export async function deleteThread(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("chat_threads").delete().eq("id", z.uuid().parse(input.id));
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/chat", "layout");
  return {};
}

export async function deleteAllThreads(): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("chat_threads").delete().not("id", "is", null);
  if (error) return { error: SAVE_FAILED };
  revalidatePath("/chat", "layout");
  return {};
}

export async function saveScopes(input: { scopes: Scope[] }): Promise<ActionResult> {
  await requireAdmin();
  const parsed = z.array(z.enum(SCOPE_KEYS)).max(SCOPE_KEYS.length).safeParse(input.scopes);
  if (!parsed.success) return { error: SAVE_FAILED };
  const scopes = [...new Set(parsed.data)];
  const supabase = await createClient();
  const { error } = await supabase.from("settings").upsert({ ai_scopes: scopes }, { onConflict: "user_id" });
  if (error) return { error: SAVE_FAILED };
  await logActivity("ai_access_changed", scopes.join(", ") || "সব বন্ধ");
  revalidatePath("/chat", "layout");
  return {};
}
