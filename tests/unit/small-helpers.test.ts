import { describe, expect, it } from "vitest";
import { cardOrder, moveCard } from "@/features/dashboard/order";
import { toCsv } from "@/lib/csv";
import { groupBy } from "@/lib/group";

describe("Dashboard card-এর ক্রম", () => {
  it("save করা ক্রম রাখে, নতুন card শেষে বসায়, অচেনা নাম বাদ দেয়", () => {
    expect(cardOrder([])).toEqual(["money", "attendance", "tasks", "habits", "upcoming"]);
    expect(cardOrder(["tasks", "old-card", "tasks", "money"])).toEqual(["tasks", "money", "attendance", "habits", "upcoming"]);
  });
  it("প্রথমটা উপরে বা শেষেরটা নিচে যায় না", () => {
    const order = cardOrder([]);
    expect(moveCard(order, "money", -1)).toBe(order);
    expect(moveCard(order, "upcoming", 1)).toBe(order);
    expect(moveCard(order, "tasks", -1)).toEqual(["money", "tasks", "attendance", "habits", "upcoming"]);
  });
});

it("CSV: comma, quote, বাংলা ঠিক থাকে, আর Excel formula চলে না", () => {
  expect(toCsv([["ক", 'বলল "হ্যাঁ", পরে', null, 5], ["=1+1", "-5", "@x", "ok"]])).toBe(
    '\uFEFFক,"বলল ""হ্যাঁ"", পরে",,5\r\n\'=1+1,\'-5,\'@x,ok\r\n',
  );
});

it("groupBy ক্রম ঠিক রাখে", () => {
  expect(groupBy([3, 1, 4, 1, 5], (n) => n % 2)).toEqual([
    [1, [3, 1, 1, 5]],
    [0, [4]],
  ]);
});
