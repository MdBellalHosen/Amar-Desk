import { toBanglaDigits } from "@/lib/digits";

const LABELS: Record<string, string> = {
  accounts: "account",
  transactions: "আয় ও ব্যয়ের entry",
  recurring_entries: "recurring entry",
  bills: "bill",
  budgets: "budget",
  loans: "ধারের হিসাব",
  attendance_records: "হাজিরা",
  projects: "project",
  tasks: "task",
  expiries: "মেয়াদ",
  goals: "লক্ষ্য",
  habits: "habit",
  journal_entries: "দিনের journal",
  contacts: "contact",
  bookmarks: "bookmark",
  courses: "course",
  notes: "note",
  vault_items: "password",
  documents: "document",
};

/** "৩টা account, ৪৫টা আয় ও ব্যয়ের entry, ১২টা password". */
export const describeCounts = (counts: Record<string, number>) =>
  Object.entries(LABELS)
    .filter(([key]) => counts[key] > 0)
    .map(([key, label]) => `${toBanglaDigits(counts[key])}টা ${label}`)
    .join(", ") || "কোনো data নেই";
