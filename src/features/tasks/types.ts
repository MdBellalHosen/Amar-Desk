export type Subtask = { id: string; title: string; done: boolean };
export type RepeatRule = "daily" | "weekly" | "monthly" | "yearly";
export type Priority = 1 | 2 | 3;

export type Task = {
  id: string;
  title: string;
  priority: Priority;
  due_on: string | null;
  due_time: string | null;
  repeat_rule: RepeatRule | null;
  subtasks: Subtask[];
  note: string | null;
  project_id: string | null;
  started_at: string | null;
  done_at: string | null;
};

/** Where a task is on a project's board (PRD M15). */
export const STAGES = { todo: "Todo", doing: "Doing", done: "Done" } as const;
export type Stage = keyof typeof STAGES;
export const stageOf = (task: Pick<Task, "started_at" | "done_at">): Stage =>
  task.done_at ? "done" : task.started_at ? "doing" : "todo";

export const PRIORITIES = [
  { value: "1", label: "জরুরি" },
  { value: "2", label: "সাধারণ" },
  { value: "3", label: "কম জরুরি" },
] as const;

export const REPEATS: Record<RepeatRule, string> = {
  daily: "প্রতিদিন",
  weekly: "প্রতি সপ্তাহে",
  monthly: "প্রতি মাসে",
  yearly: "প্রতি বছর",
};
