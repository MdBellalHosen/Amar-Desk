import type { Status } from "@/lib/attendance";
import type { RepeatRule } from "@/features/tasks/types";

/** What the AI suggests writing. Names are for the card, ids are for saving. */
export type ProposalPayload =
  | {
      kind: "entry";
      type: "income" | "expense";
      amount_minor: number;
      account_id: string;
      account: string;
      category_id: string | null;
      category: string | null;
      occurred_on: string;
      note: string | null;
    }
  | { kind: "attendance"; place_id: string; place: string; date: string; session_no: number; status: Status }
  | { kind: "task"; title: string; due_on: string | null; due_time: string | null; repeat_rule: RepeatRule | null }
  | { kind: "task_done"; task_id: string; title: string }
  | { kind: "bill_paid"; bill_id: string; bill: string; due: string; amount_minor: number; account_id: string; account: string; paid_on: string };

export type Proposal = { id: string; payload: ProposalPayload; status: "waiting" | "saved" | "dismissed" };
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; proposals: Proposal[] };
export type Thread = { id: string; title: string; updated_at: string };

/** One line of JSON each, in the order things happen. */
export type ChatEvent =
  | { type: "thread"; id: string }
  | { type: "looking"; scope: string }
  | { type: "text"; text: string }
  | { type: "proposal"; proposal: Proposal }
  | { type: "usage"; used: number; limit: number }
  | { type: "error"; message: string };
