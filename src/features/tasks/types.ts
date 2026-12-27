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
  done_at: string | null;
};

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
