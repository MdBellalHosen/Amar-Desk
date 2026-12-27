import { describe, expect, it } from "vitest";
import { attendanceRate } from "@/lib/attendance";
import { addDays, addMonths, daysInMonth, friendlyDate, isDate, todayInDhaka, weekdayOf } from "@/lib/dates";
import { formatTaka, parseTaka, takaInput } from "@/lib/money";

describe("টাকা", () => {
  it.each([
    ["1250", 125000],
    ["1,250.5", 125050],
    ["০.০৫", 5],
    ["১,২৫,০৫০.৭৫", 12505075],
    ["৳ 20", 2000],
    [".5", 50],
    ["1.", 100],
    ["1.1", 110],
    ["4.35", 435], // 4.35 * 100 is 434.99999 in floating point
  ])("%s = %i পয়সা", (text, minor) => expect(parseTaka(text)).toBe(minor));

  it.each(["", ".", "abc", "-5", "1.234", "1.2.3", "99999999999999", "1e5"])("%j নেয় না", (text) =>
    expect(parseTaka(text)).toBeNull(),
  );

  it("দেখানো ও আবার পড়া একই থাকে", () => {
    expect(formatTaka(12505000)).toBe("৳1,25,050");
    expect(formatTaka(-5)).toBe("−৳0.05");
    for (const minor of [1, 99, 100, 12345, 999_999_999_999_99]) {
      expect(parseTaka(takaInput(minor))).toBe(minor);
      expect(parseTaka(formatTaka(minor))).toBe(minor);
    }
  });
});

describe("তারিখ", () => {
  it("রাত ১২টায় ঢাকার নতুন দিন শুরু হয়, UTC-র নয়", () => {
    expect(todayInDhaka(new Date("2026-12-27T17:59:00Z"))).toBe("2026-12-27");
    expect(todayInDhaka(new Date("2026-12-27T18:00:00Z"))).toBe("2026-12-28");
  });

  it("মাস ও দিন যোগ", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(daysInMonth("2028-02")).toBe("29");
    expect(weekdayOf("2026-12-27")).toBe(0);
    expect(friendlyDate("2026-12-27", "2026-12-28")).toBe("গতকাল");
    expect(isDate("2026-02-30")).toBe(false);
  });
});

describe("Attendance হার (PRD M05)", () => {
  const rule = { target_percent: 75, count_late: true };

  it("(Present + Late) ÷ (Present + Late + Absent)", () => {
    expect(attendanceRate({ present: 6, late: 2, absent: 2 }, rule)).toMatchObject({ percent: 80, below: false });
    expect(attendanceRate({ present: 6, late: 2, absent: 2 }, { ...rule, count_late: false })).toMatchObject({
      percent: 60,
      below: true,
    });
    expect(attendanceRate({ present: 0, late: 0, absent: 0 }, rule)).toMatchObject({ percent: null, below: false });
  });

  it("'আর কয়টা class' সংখ্যাটা সবচেয়ে ছোট সঠিক সংখ্যা", () => {
    for (const target_percent of [50, 60, 75, 80, 99]) {
      for (let present = 0; present <= 12; present++) {
        for (let absent = 0; absent <= 12; absent++) {
          const now = attendanceRate({ present, late: 0, absent }, { target_percent, count_late: true });
          const reaches = (extra: number) => (present + extra) * 100 >= target_percent * (present + extra + absent);
          const survives = (missed: number) => present * 100 >= target_percent * (present + absent + missed);
          if (now.below) {
            expect(reaches(now.needed!)).toBe(true);
            expect(reaches(now.needed! - 1)).toBe(false);
          } else {
            expect(survives(now.canMiss)).toBe(true);
            if (present + absent > 0) expect(survives(now.canMiss + 1)).toBe(false);
          }
        }
      }
    }
    expect(attendanceRate({ present: 9, late: 0, absent: 1 }, { target_percent: 100, count_late: true }).needed).toBeNull();
  });
});
