export type EventKind = "class" | "task" | "bill" | "loan" | "expiry" | "document" | "birthday" | "goal";

export type CalendarEvent = {
  kind: EventKind;
  id: string;
  /** Null for a locked document. */
  title: string | null;
  happens_on: string;
  at_time: string | null;
  amount_minor: number | null;
  done: boolean;
};

const ORDER: EventKind[] = ["birthday", "class", "task", "bill", "loan", "expiry", "document", "goal"];

/** Things with a time first, by the clock. Then by kind. */
export const inOrder = (a: CalendarEvent, b: CalendarEvent) =>
  (a.at_time ?? "99").localeCompare(b.at_time ?? "99") ||
  ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
  (a.title ?? "").localeCompare(b.title ?? "");
