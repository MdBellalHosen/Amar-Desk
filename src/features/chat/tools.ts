import "server-only";
import { z } from "zod";
import { getPlaces, getTodaySlots } from "@/features/attendance/queries";
import { getBills } from "@/features/bills/queries";
import { dueText } from "@/features/bills/types";
import { getAccounts, getAllTransactions, getCategories, getMoneyChoices } from "@/features/money/queries";
import { getOpenTasks } from "@/features/tasks/queries";
import type { ToolDefinition } from "@/lib/ai/completion";
import { attendanceRate, STATUSES } from "@/lib/attendance";
import { addDays, isDate, todayInDhaka, weekdayOf } from "@/lib/dates";
import { plainPreview } from "@/lib/markdown";
import { formatTaka, parseTaka } from "@/lib/money";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { matches, searchable } from "@/lib/tags";
import type { Scope } from "./scopes";
import type { ProposalPayload } from "./types";

// PRD M02: the AI never gets the Vault, Locked documents or the Journal. There is no tool for them
// here, and there must never be one. Everything runs with the Admin's own session, so Row Level
// Security applies. A tool that writes does not exist either: "propose" only fills in a card.

type Result = { data: unknown } | { proposal: ProposalPayload } | { problem: string };
type Tool = { scope: Scope; description: string; input: z.ZodType; run: (input: never) => Promise<Result> };

const tool = <Input extends z.ZodType>(
  scope: Scope,
  description: string,
  input: Input,
  run: (input: z.output<Input>) => Promise<Result>,
): Tool => ({ scope, description, input, run: run as Tool["run"] });

const date = z.string().refine(isDate, "use YYYY-MM-DD").describe("YYYY-MM-DD");
const same = (a: string, b: string) => searchable(a) === searchable(b);
/** The one the words point at: the exact name first, then the only one that contains them. */
function pick<T>(items: T[], nameOf: (item: T) => string, wanted: string): T | undefined {
  const exact = items.find((item) => same(nameOf(item), wanted));
  if (exact) return exact;
  const close = items.filter((item) => matches(searchable(nameOf(item)), wanted) || searchable(wanted).includes(searchable(nameOf(item))));
  return close.length === 1 ? close[0] : undefined;
}
const names = <T>(items: T[], nameOf: (item: T) => string) => items.map(nameOf).join(", ") || "none";
const NAME_OF = (item: { name: string }) => item.name;
const signed = (type: string, minor: number) => `${type === "income" || type.endsWith("_in") ? "+" : "-"}${formatTaka(minor)}`;

async function chooseAccount(wanted: string | undefined, usual?: string | null) {
  const { accounts, lastAccountId } = await getMoneyChoices();
  if (wanted) {
    const found = pick(accounts, NAME_OF, wanted);
    return found ?? { problem: `No account called "${wanted}". Accounts: ${names(accounts, NAME_OF)}.` };
  }
  const id = usual ?? lastAccountId;
  return accounts.find((account) => account.id === id) ?? accounts[0] ?? { problem: "There is no account yet. The user has to add one on the Money page first." };
}

function toMinor(taka: number) {
  return parseTaka(taka.toFixed(2));
}

export const TOOLS: Record<string, Tool> = {
  get_money_summary: tool(
    "money",
    "Totals of income and expense between two days, expense per category, and the current balance of each account. The totals are already added up.",
    z.strictObject({ from: date, to: date }),
    async ({ from, to }) => {
      const supabase = await createClient();
      const range = { from_date: from, to_date: to };
      const [[totals], spending, categories, accounts] = await Promise.all([
        rows<{ income_minor: number; expense_minor: number; entries: number }>(supabase.rpc("money_totals", range)),
        rows<{ category_id: string | null; amount_minor: number }>(supabase.rpc("spending_by_category", range)),
        getCategories(),
        getAccounts(),
      ]);
      return {
        data: {
          from,
          to,
          income: formatTaka(totals.income_minor),
          expense: formatTaka(totals.expense_minor),
          left: formatTaka(totals.income_minor - totals.expense_minor),
          entries: totals.entries,
          expense_by_category: spending.slice(0, 15).map((row) => ({
            category: categories.find((category) => category.id === row.category_id)?.name ?? "Category ছাড়া",
            amount: formatTaka(row.amount_minor),
          })),
          balance_now: formatTaka(accounts.reduce((sum, account) => sum + account.balance_minor, 0)),
          accounts: accounts
            .filter((account) => !account.archived_at)
            .map((account) => ({ name: account.name, balance: formatTaka(account.balance_minor) })),
        },
      };
    },
  ),

  find_money_entries: tool(
    "money",
    "Single entries between two days, newest first, at most 20. `text` searches in category, account and note. Types loan_in and loan_out are lent or borrowed money: neither income nor expense.",
    z.strictObject({ from: date, to: date, text: z.string().max(100).optional() }),
    async ({ from, to, text }) => {
      const [entries, categories, accounts] = await Promise.all([getAllTransactions(from, to), getCategories(), getAccounts()]);
      const found = entries
        .filter((entry) => entry.type !== "transfer_in")
        .map((entry) => ({
          date: entry.occurred_on,
          type: entry.type.replace("transfer_out", "transfer"),
          amount: signed(entry.type, entry.amount_minor),
          category: categories.find((category) => category.id === entry.category_id)?.name ?? null,
          account: accounts.find((account) => account.id === entry.account_id)?.name ?? null,
          note: entry.note?.slice(0, 120) ?? null,
        }))
        .filter((entry) => !text || matches(searchable(entry.category, entry.account, entry.note), text));
      return { data: { found: found.length, entries: found.slice(0, 20) } };
    },
  ),

  propose_money_entry: tool(
    "money",
    "Fill in a card for one new income or expense. The user confirms it. Use when the user says they spent, paid, bought, earned or received something.",
    z.strictObject({
      type: z.enum(["income", "expense"]),
      amount: z.number().positive().max(1e12).describe("taka"),
      category: z.string().max(60).optional().describe("one of the user's categories"),
      account: z.string().max(60).optional().describe("only if the user named one"),
      date: date.optional().describe("YYYY-MM-DD, today if left out"),
      note: z.string().max(200).optional().describe("what it was for, in the user's words"),
    }),
    async (input) => {
      const amount_minor = toMinor(input.amount);
      if (!amount_minor) return { problem: "The amount is not a valid number of taka." };
      const account = await chooseAccount(input.account);
      if ("problem" in account) return account;
      const categories = (await getCategories()).filter((item) => item.kind === input.type && !item.archived_at);
      const category = input.category ? pick(categories, NAME_OF, input.category) : undefined;
      if (input.category && !category) return { problem: `No such category. Pick one or leave it out: ${names(categories, NAME_OF)}.` };
      return {
        proposal: {
          kind: "entry",
          type: input.type,
          amount_minor,
          account_id: account.id,
          account: account.name,
          category_id: category?.id ?? null,
          category: category?.name ?? null,
          occurred_on: input.date ?? todayInDhaka(),
          note: input.note?.trim() || null,
        },
      };
    },
  ),

  get_attendance: tool(
    "attendance",
    "Attendance rate of every class or workplace, how many more are needed for the target, and today's classes.",
    z.strictObject({}),
    async () => {
      const [places, slots] = await Promise.all([getPlaces(), getTodaySlots()]);
      return {
        data: {
          places: places
            .filter((place) => !place.archived_at)
            .map((place) => {
              const { percent, below, needed, canMiss } = attendanceRate(place, place);
              return {
                name: place.name,
                rate: percent === null ? "no classes yet" : `${Math.round(percent)}%`,
                present: place.present,
                late: place.late,
                absent: place.absent,
                target: `${place.target_percent}%`,
                ...(below ? { below_target: true, classes_needed_in_a_row: needed } : { can_still_miss: canMiss }),
              };
            }),
          today: slots.map((slot) => ({ name: slot.name, session: slot.session_no, status: slot.status ?? "not marked" })),
        },
      };
    },
  ),

  propose_attendance: tool(
    "attendance",
    "Fill in a card that marks attendance for one class or workplace. The user confirms it.",
    z.strictObject({
      place: z.string().max(60).optional().describe("leave out if the user named none"),
      status: z.enum(STATUSES),
      date: date.optional().describe("YYYY-MM-DD, today if left out"),
      session: z.int().min(1).max(6).optional(),
    }),
    async ({ place: wanted, status, date: day = todayInDhaka(), session }) => {
      const places = (await getPlaces()).filter((place) => !place.archived_at);
      const planned = places.filter((place) => place.weekdays.includes(weekdayOf(day)));
      const place = wanted ? pick(places, NAME_OF, wanted) : planned.length === 1 ? planned[0] : places.length === 1 ? places[0] : undefined;
      if (!place) return { problem: `Ask which one: ${names(planned.length > 0 && !wanted ? planned : places, NAME_OF)}.` };
      if (day > todayInDhaka()) return { problem: "That day has not come yet." };
      return { proposal: { kind: "attendance", place_id: place.id, place: place.name, date: day, session_no: session ?? 1, status } };
    },
  ),

  get_tasks: tool(
    "tasks",
    "Open tasks, at most 25. late: before today. today: due today. upcoming: later. all: also those without a date.",
    z.strictObject({ view: z.enum(["late", "today", "upcoming", "all"]) }),
    async ({ view }) => {
      const today = todayInDhaka();
      const tasks = (await getOpenTasks()).filter(({ due_on }) => {
        if (view === "all") return true;
        if (due_on === null) return false;
        return view === "late" ? due_on < today : view === "today" ? due_on === today : due_on > today;
      });
      return {
        data: {
          found: tasks.length,
          tasks: tasks.slice(0, 25).map((task) => ({
            title: task.title,
            due: [task.due_on, task.due_time?.slice(0, 5)].filter(Boolean).join(" ") || null,
            repeats: task.repeat_rule,
            urgent: task.priority === 1,
          })),
        },
      };
    },
  ),

  propose_task: tool(
    "tasks",
    "Fill in a card for one new task or reminder. With due_time the phone reminds the user at that time. The user confirms it.",
    z.strictObject({
      title: z.string().trim().min(1).max(200),
      due_on: date.optional(),
      due_time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .optional()
        .describe("24-hour HH:MM. A bare hour from 1 to 7 usually means the afternoon"),
      repeat: z.enum(["daily", "weekly", "monthly", "yearly"]).optional(),
    }),
    async ({ title, due_on, due_time, repeat }) => ({
      proposal: {
        kind: "task",
        title,
        due_on: due_on ?? (due_time || repeat ? todayInDhaka() : null),
        due_time: due_time ?? null,
        repeat_rule: repeat ?? null,
      },
    }),
  ),

  propose_task_done: tool(
    "tasks",
    "Fill in a card that ticks off one open task. The user confirms it.",
    z.strictObject({ title: z.string().min(1).max(200) }),
    async ({ title }) => {
      const tasks = await getOpenTasks();
      const task = pick(tasks, (item) => item.title, title);
      if (!task) return { problem: `Not one clear match. Open tasks: ${names(tasks.slice(0, 15), (item) => item.title)}.` };
      return { proposal: { kind: "task_done", task_id: task.id, title: task.title } };
    },
  ),

  get_bills: tool("bills", "Every regular bill with its amount and next due date.", z.strictObject({}), async () => {
    const today = todayInDhaka();
    const bills = await getBills();
    return {
      data: {
        bills: bills.map((bill) => ({
          name: bill.name,
          amount: formatTaka(bill.amount_minor),
          repeats: bill.cycle,
          due: bill.next_due_on,
          status: dueText(bill.next_due_on, today),
        })),
      },
    };
  }),

  propose_bill_paid: tool(
    "bills",
    "Fill in a card that marks one bill as paid: it adds the expense and moves the bill to its next date. The user confirms it.",
    z.strictObject({
      bill: z.string().min(1).max(80),
      amount: z.number().positive().max(1e12).optional().describe("taka, only if it differs from the usual"),
      account: z.string().max(60).optional().describe("only if the user named one"),
    }),
    async (input) => {
      const bills = await getBills();
      const bill = pick(bills, NAME_OF, input.bill);
      if (!bill) return { problem: `No such bill. Bills: ${names(bills, NAME_OF)}.` };
      const account = await chooseAccount(input.account, bill.account_id);
      if ("problem" in account) return account;
      const amount_minor = input.amount === undefined ? bill.amount_minor : toMinor(input.amount);
      if (!amount_minor) return { problem: "The amount is not a valid number of taka." };
      return {
        proposal: {
          kind: "bill_paid",
          bill_id: bill.id,
          bill: bill.name,
          due: bill.next_due_on,
          amount_minor,
          account_id: account.id,
          account: account.name,
          paid_on: todayInDhaka(),
        },
      };
    },
  ),

  search_notes: tool(
    "notes",
    "The user's own notes that contain every word of the query, at most 4, shortened.",
    z.strictObject({ query: z.string().min(1).max(100) }),
    async ({ query }) => {
      const supabase = await createClient();
      const hits = (await rows<{ kind: string; id: string }>(supabase.rpc("search_all", { query }))).filter((hit) => hit.kind === "note");
      if (hits.length === 0) return { data: { found: 0 } };
      const notes = await rows<{ title: string; body: string; updated_at: string }>(
        supabase.from("notes").select("title,body,updated_at").in("id", hits.slice(0, 4).map((hit) => hit.id)),
      );
      return {
        data: {
          found: hits.length,
          notes: notes.map((note) => ({ title: note.title, changed: note.updated_at.slice(0, 10), text: plainPreview(note.body, 900) })),
        },
      };
    },
  ),

  search_documents: tool(
    "documents",
    "Names, folders and expiry dates of the user's ordinary documents, at most 10. Never what is inside them.",
    z.strictObject({ query: z.string().max(100).optional().describe("leave out to list those that expire within 90 days") }),
    async ({ query }) => {
      const supabase = await createClient();
      const documents = await rows<{ title: string; folder: string | null; expires_on: string | null; tags: string[] }>(
        supabase
          .from("documents")
          .select("title,folder,expires_on,tags")
          .eq("mode", "normal")
          .not("uploaded_at", "is", null)
          .is("deleted_at", null)
          .order("expires_on", { nullsFirst: false })
          .limit(1000),
      );
      const soon = addDays(todayInDhaka(), 90);
      const found = documents.filter((item) =>
        query ? matches(searchable(item.title, item.folder, ...item.tags), query) : item.expires_on !== null && item.expires_on <= soon,
      );
      return {
        data: {
          found: found.length,
          documents: found.slice(0, 10).map(({ title, folder, expires_on }) => ({ title, folder, expires_on })),
          note: "Locked documents are never listed here.",
        },
      };
    },
  ),
};

export function toolsFor(scopes: readonly Scope[]): ToolDefinition[] {
  return Object.entries(TOOLS)
    .filter(([, { scope }]) => scopes.includes(scope))
    .map(([name, { description, input }]) => {
      const parameters = z.toJSONSchema(input, { io: "input" });
      delete parameters.$schema;
      return { type: "function", function: { name, description, parameters } };
    });
}

/** Checks the name, the permission and the input again: the AI's words are not trusted. */
export async function runTool(name: string, json: string, scopes: readonly Scope[]): Promise<Result & { scope?: Scope }> {
  const found = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;
  if (!found || !scopes.includes(found.scope)) return { problem: "There is no such tool, or the user has not allowed it." };
  let input: unknown;
  try {
    input = JSON.parse(json || "{}");
  } catch {
    return { problem: "The arguments were not valid JSON." };
  }
  const parsed = found.input.safeParse(input);
  if (!parsed.success) return { problem: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
  return { ...(await found.run(parsed.data as never)), scope: found.scope };
}
