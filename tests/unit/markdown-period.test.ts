import { describe, expect, it } from "vitest";
import { deviceName } from "@/features/activity/device";
import { monthRange, readPeriod, shortTaka, toSlices } from "@/features/analytics/period";
import { parseInline, parseMarkdown, plainPreview, toggleCheck, togglePrefix } from "@/lib/markdown";

describe("Markdown (M14)", () => {
  it("শিরোনাম, তালিকা, checklist, quote, code", () => {
    const blocks = parseMarkdown("# বাজার\n- [ ] চাল\n- [x] ডাল\n\n১. এক\n২. দুই\n\n> কথা\n```\n**কাঁচা**\n```\n---\nশেষ");
    expect(blocks.map((block) => block.type)).toEqual(["heading", "checklist", "list", "quote", "code", "rule", "paragraph"]);
    expect(blocks[1]).toMatchObject({ items: [{ checked: false, line: 1 }, { checked: true, line: 2 }] });
    expect(blocks[2]).toMatchObject({ ordered: true });
    expect(blocks[4]).toEqual({ type: "code", text: "**কাঁচা**" });
  });

  it("শুধু http ও https link হয়, HTML লেখাই থাকে", () => {
    expect(parseInline("[x](javascript:alert(1)) <img onerror=1>").every((part) => part.type === "text")).toBe(true);
    expect(parseInline("দেখো https://a.com/x?y=1 এখন")).toEqual([
      { type: "text", text: "দেখো " },
      { type: "link", text: "https://a.com/x?y=1", href: "https://a.com/x?y=1" },
      { type: "text", text: " এখন" },
    ]);
    expect(parseInline("**ক** *খ* `গ`").map((part) => part.type)).toEqual(["bold", "text", "italic", "text", "code"]);
    expect(parseInline("5 * 3 * 2")).toEqual([{ type: "text", text: "5 * 3 * 2" }]);
  });

  it("checkbox টিক দিলে শুধু ওই লাইন বদলায়", () => {
    const note = "- [ ] ক\n- [x] খ";
    expect(toggleCheck(note, 0)).toBe("- [x] ক\n- [x] খ");
    expect(toggleCheck(note, 1)).toBe("- [ ] ক\n- [ ] খ");
  });

  it("toolbar: বাছাই করা সব লাইনে চিহ্ন বসায়, আবার চাপলে তোলে", () => {
    const on = togglePrefix("ক\nখ\nগ", 0, 3, "- ");
    expect(on.text).toBe("- ক\n- খ\nগ");
    expect(togglePrefix(on.text, 0, 7, "- ").text).toBe("ক\nখ\nগ");
    expect(togglePrefix("", 0, 0, "- [ ] ")).toEqual({ text: "- [ ] ", cursor: 6 });
  });

  it("তালিকার জন্য এক লাইনের সারাংশ", () => {
    expect(plainPreview("## কাজ\n- [ ] **জরুরি** [link](https://a.com)")).toBe("কাজ জরুরি link");
  });
});

describe("Analytics-এর সময় ও ভাগ", () => {
  const today = "2026-12-28";
  it("সময়", () => {
    expect(readPeriod({}, today)).toEqual({ name: "30", from: "2026-11-29", to: today });
    expect(readPeriod({ period: "7" }, today).from).toBe("2026-12-22");
    expect(readPeriod({ period: "month" }, today).from).toBe("2026-12-01");
    expect(readPeriod({ period: "custom", from: "2026-05-02", to: "2026-04-01" }, today)).toMatchObject({ from: "2026-04-01", to: "2026-05-02" });
    expect(readPeriod({ period: "custom", from: "x", to: today }, today).name).toBe("30");
    expect(readPeriod({ period: "custom", from: "1900-01-01", to: today }, today).from > "2016-01-01").toBe(true);
    expect(monthRange(readPeriod({ period: "7" }, today))).toEqual({ from: "2026-07-01", to: today });
    expect(monthRange(readPeriod({ period: "year" }, today)).from).toBe("2026-01-01");
  });

  it("শীর্ষ ৫ + বাকি সব, যোগফল মেলে", () => {
    const totals = [90, 50, 40, 30, 20, 10, 5, 5].map((amount_minor, i) => ({ category_id: i === 2 ? null : `c${i}`, amount_minor }));
    const slices = toSlices(totals, (id) => id ?? "ছাড়া");
    expect(slices.map((s) => s.name)).toEqual(["c0", "c1", "ছাড়া", "c3", "c4", "বাকি সব"]);
    expect(slices.at(-1)).toMatchObject({ amount: 20, categoryIds: ["c5", "c6", "c7"] });
    expect(slices.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
    expect(toSlices(totals.slice(0, 6), (id) => id ?? "")).toHaveLength(6);
    expect(toSlices([], String)).toEqual([]);
  });

  it("ছোট করে লেখা টাকা", () => {
    expect([5000, 8710000, 12500000, -4500000, 2_500_000_000].map(shortTaka)).toEqual(["৳50", "৳87.1k", "৳1.3\u00a0লাখ", "−৳45k", "৳2.5\u00a0কোটি"]);
  });
});

it("Activity Log-এ device-এর নাম", () => {
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Version/18.4 Mobile/15E148 Safari/604.1")).toBe("iPhone, Safari");
  expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36 Edg/140")).toBe("Windows, Edge");
  expect(deviceName("")).toBe("অচেনা device");
});
