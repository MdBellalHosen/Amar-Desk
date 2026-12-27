import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import {
  dateOrder,
  guessColumns,
  parseCsv,
  readAmount,
  readDate,
  toEntries,
  withoutDuplicates,
} from "@/lib/csv-import";

const read = (text: string) => {
  const [header, ...rows] = parseCsv(text);
  return toEntries(rows, guessColumns(header));
};

describe("CSV import (M06)", () => {
  it("quote, comma, নতুন লাইন, ; আর Excel-এর BOM সামলায়", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","line1\nline2"\r\n\r\n1,2')).toEqual([
      ["a", "b"],
      ['x, "y"', "line1\nline2"],
      ["1", "2"],
    ]);
    expect(parseCsv("a;b;c\n1,5;2;3")).toEqual([["a", "b", "c"], ["1,5", "2", "3"]]);
  });

  it("নিজের export করা file আবার পড়তে পারে", () => {
    const csv = toCsv([
      ["Date", "Type", "Amount", "Category", "Account", "Note"],
      ["2026-12-28", "Expense", "1250.50", "খাবার", "Cash", "=রাতের খাবার, সবাই"],
      ["2026-12-27", "Transfer out", "500", "", "Cash", ""],
      ["2026-12-26", "Income", "32000", "বেতন", "Bank", ""],
    ]);
    expect(read(csv)).toEqual({
      entries: [
        { type: "expense", amount_minor: 125050, occurred_on: "2026-12-28", category: "খাবার", account: "Cash", note: "=রাতের খাবার, সবাই" },
        { type: "income", amount_minor: 3200000, occurred_on: "2026-12-26", category: "বেতন", account: "Bank", note: "" },
      ],
      skipped: 1,
      problems: [],
    });
  });

  it("Bank statement-এর আলাদা Debit ও Credit column বোঝে", () => {
    const { entries } = read("Transaction Date,Description,Debit,Credit,Balance\n05/12/2026,ATM,\"2,000.00\",,10\n25/12/2026,Salary,,\"45,000.00\",20");
    expect(entries.map((e) => [e.type, e.amount_minor, e.occurred_on, e.note])).toEqual([
      ["expense", 200000, "2026-12-05", "ATM"],
      ["income", 4500000, "2026-12-25", "Salary"],
    ]);
  });

  it("minus থাকলে সেটা ব্যয়, কোনো চিহ্ন না থাকলে সব ব্যয়", () => {
    expect(read("date,amount\n2026-12-01,-50\n2026-12-02,70").entries.map((e) => e.type)).toEqual(["expense", "income"]);
    expect(read("date,amount\n2026-12-01,50\n2026-12-02,70").entries.map((e) => e.type)).toEqual(["expense", "expense"]);
  });

  it("পড়া যায় না এমন লাইনের নম্বর বলে, চুপচাপ বাদ দেয় না", () => {
    expect(read("date,amount\n2026-12-01,50\nকাল,70\n2026-13-01,5\n2026-12-04,abc").problems).toEqual([3, 4, 5]);
  });

  it("তারিখের নানা রূপ", () => {
    expect(dateOrder(["03/04/2026", "05/06/2026"])).toBe("day-first");
    expect(dateOrder(["03/04/2026", "12/28/2026"])).toBe("month-first");
    expect(readDate("03/04/2026", "day-first")).toBe("2026-04-03");
    expect(readDate("12/28/2026 10:30 PM", "month-first")).toBe("2026-12-28");
    expect(readDate("২৮-১২-২০২৬", "day-first")).toBe("2026-12-28");
    expect(readDate("28 Dec 2026", "day-first")).toBe("2026-12-28");
    expect(readDate("December 28, 2026", "day-first")).toBe("2026-12-28");
    expect(readDate("31/02/2026", "day-first")).toBeNull();
    expect(readAmount("(1,250.00)")).toEqual({ minor: 125000, negative: true });
    expect(readAmount("BDT 90")).toEqual({ minor: 9000, negative: false });
  });

  it("একই file দুইবার দিলে দ্বিতীয়বার কিছু যোগ হয় না, কিন্তু এক দিনের দুটো একই খরচ থাকে", () => {
    const bus = { account_id: "a", type: "expense" as const, amount_minor: 2000, occurred_on: "2026-12-28", note: "বাস" };
    expect(withoutDuplicates([bus, bus], [])).toHaveLength(2);
    expect(withoutDuplicates([bus, bus], [bus])).toHaveLength(1);
    expect(withoutDuplicates([bus, bus], [bus, bus])).toHaveLength(0);
  });
});
