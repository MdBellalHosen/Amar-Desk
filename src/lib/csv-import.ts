import { isDate } from "./dates";
import { toLatinDigits } from "./digits";
import { parseTaka } from "./money";

/** Quotes, commas inside quotes, and files that use ; or tab instead of a comma. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/[\r\n]|$/));
  const separator = [",", ";", "\t"].reduce((best, mark) =>
    firstLine.split(mark).length > firstLine.split(best).length ? mark : best,
  );
  const table: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value !== "")) table.push(row);
    row = [];
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') cell += source[++i];
      else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === separator) endCell();
    else if (char === "\n") endRow();
    else if (char !== "\r") cell += char;
  }
  endRow();
  return table;
}

export const FIELDS = ["date", "amount", "income", "expense", "type", "category", "account", "note"] as const;
export type Field = (typeof FIELDS)[number];
/** Which column of the file each field comes from. -1: it is not in the file. */
export type Columns = Record<Field, number>;

const NAMES: Record<Field, RegExp> = {
  date: /date|তারিখ|time/i,
  income: /income|credit|deposit|cash ?in|received|আয়|জমা/i,
  expense: /expense|debit|withdraw|cash ?out|spent|ব্যয়|খরচ/i,
  amount: /amount|total|taka|bdt|টাকা|পরিমাণ/i,
  type: /^type$|kind|ধরন/i,
  category: /category|খাত/i,
  account: /account|wallet|হিসাব/i,
  note: /note|description|details|narration|particular|remark|reference|বিবরণ/i,
};

export function guessColumns(header: string[]): Columns {
  const taken = new Set<number>();
  const columns = Object.fromEntries(FIELDS.map((field) => [field, -1])) as Columns;
  for (const field of FIELDS) {
    const index = header.findIndex((name, i) => !taken.has(i) && NAMES[field].test(name.normalize("NFC")));
    if (index >= 0) {
      columns[field] = index;
      taken.add(index);
    }
  }
  return columns;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
type DateOrder = "day-first" | "month-first";

/** 03/04/2026 can be read two ways. The whole column decides. With no proof: day first, as in Bangladesh. */
export function dateOrder(values: string[]): DateOrder {
  const isMonthFirst = values.some((value) => {
    const match = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(toLatinDigits(value));
    return match !== null && Number(match[2]) > 12;
  });
  return isMonthFirst ? "month-first" : "day-first";
}

export function readDate(value: string, order: DateOrder): string | null {
  const text = toLatinDigits(value).trim();
  const build = (year: string, month: number, day: string) => {
    const date = `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isDate(date) ? date : null;
  };
  let match = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/.exec(text);
  if (match) return build(match[1], Number(match[2]), match[3]);
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(text);
  if (match) {
    return order === "day-first" ? build(match[3], Number(match[2]), match[1]) : build(match[3], Number(match[1]), match[2]);
  }
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  match = /^(\d{1,2})[\s-]+([a-z]{3,9})[\s,-]+(\d{4}|\d{2})(?!\d)/i.exec(text); // 28 Dec 2026
  if (match && month(match[2])) return build(match[3], month(match[2]), match[1]);
  match = /^([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/i.exec(text); // Dec 28, 2026
  if (match && month(match[1])) return build(match[3], month(match[1]), match[2]);
  return null;
}

/** "-1,250.00", "(1,250)" and "1250 BDT". The sign tells income from expense when nothing else does. */
export function readAmount(value: string): { minor: number; negative: boolean } | null {
  const text = toLatinDigits(value).trim();
  const negative = /^[-−]|^\(.*\)$|[-−]$/.test(text);
  const minor = parseTaka(text.replace(/[-−+()]|bdt|tk\.?|taka/gi, ""));
  return minor === null ? null : { minor, negative };
}

export type ImportedEntry = {
  type: "income" | "expense";
  amount_minor: number;
  occurred_on: string;
  category: string;
  account: string;
  note: string;
};
export type ImportResult = {
  entries: ImportedEntry[];
  /** Transfers and adjustments: they are neither income nor expense, so they stay out. */
  skipped: number;
  /** Line numbers in the file that could not be read. */
  problems: number[];
};

export function toEntries(rows: string[][], columns: Columns): ImportResult {
  const at = (row: string[], field: Field) => (columns[field] >= 0 ? (row[columns[field]] ?? "") : "");
  const order = dateOrder(rows.map((row) => at(row, "date")));
  const result: ImportResult = { entries: [], skipped: 0, problems: [] };

  rows.forEach((row, index) => {
    const type = at(row, "type").toLowerCase();
    if (/transfer|adjust/.test(type)) return void result.skipped++;

    const occurred_on = readDate(at(row, "date"), order);
    const split = (["income", "expense"] as const)
      .map((kind) => ({ kind, amount: readAmount(at(row, kind)) }))
      .find(({ amount }) => amount !== null && amount.minor > 0);
    const single = readAmount(at(row, "amount"));

    let found: Pick<ImportedEntry, "type" | "amount_minor"> | null = null;
    if (split) {
      found = { type: split.kind, amount_minor: split.amount!.minor };
    } else if (single && single.minor > 0) {
      const says = NAMES.income.test(type) ? "income" : NAMES.expense.test(type) ? "expense" : null;
      // Without a type, a file with minus signs marks its expenses. Without those, everything is an expense.
      const signed = columns.amount >= 0 && rows.some((other) => readAmount(at(other, "amount"))?.negative);
      found = { type: says ?? (signed && !single.negative ? "income" : "expense"), amount_minor: single.minor };
    }
    if (!occurred_on || !found) return void result.problems.push(index + 2); // line 1 is the header
    result.entries.push({
      ...found,
      occurred_on,
      category: at(row, "category").slice(0, 40),
      account: at(row, "account"),
      note: at(row, "note").replace(/^'(?=[=+\-@])/, "").slice(0, 500), // undo the guard that our own export adds
    });
  });
  return result;
}

/** The same entry twice in one file is two real entries. Twice in two files is one. */
export function withoutDuplicates<T extends Pick<ImportedEntry, "type" | "amount_minor" | "occurred_on" | "note">>(
  incoming: (T & { account_id: string })[],
  existing: { account_id: string; type: string; amount_minor: number; occurred_on: string; note: string | null }[],
) {
  const keyOf = (entry: (typeof existing)[number]) =>
    JSON.stringify([entry.account_id, entry.type, entry.amount_minor, entry.occurred_on, entry.note ?? ""]);
  const have = new Map<string, number>();
  for (const entry of existing) have.set(keyOf(entry), (have.get(keyOf(entry)) ?? 0) + 1);
  return incoming.filter((entry) => {
    const left = have.get(keyOf(entry)) ?? 0;
    if (left > 0) have.set(keyOf(entry), left - 1);
    return left === 0;
  });
}
