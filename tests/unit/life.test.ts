import { describe, expect, it } from "vitest";
import { birthdayText, type Contact, nextBirthday, telLink } from "@/features/contacts/types";
import { type Goal, goalText, neededPerMonth } from "@/features/goals/types";
import { type Habit, habitText, heatmapStart, weekStart } from "@/features/habits/types";
import { timeText } from "@/features/learning/types";
import { countInput, optionalLinkInput } from "@/lib/form-input";

const today = "2026-12-28"; // a Monday

describe("Goals (M11)", () => {
  const goal = (change: Partial<Goal>): Goal => ({
    id: "g",
    title: "Laptop",
    kind: "money",
    unit: null,
    target: 8_000_000,
    current: 2_000_000,
    due_on: "2027-06-28",
    note: null,
    ...change,
  });

  it("মাসে কত লাগবে, পুরো টাকায় উপরের দিকে", () => {
    expect(neededPerMonth(goal({}), today)).toBe(1_000_000); // 60,000 taka in 6 months
    expect(neededPerMonth(goal({ due_on: "2027-07-28" }), today)).toBe(857_200); // 8,571.43 becomes 8,572
    expect(neededPerMonth(goal({ kind: "count", unit: "বই", target: 12, current: 2, due_on: "2027-04-28" }), today)).toBe(3);
  });

  it("তারিখ না থাকলে, পার হলে বা পূরণ হলে মাসের হিসাব নেই", () => {
    expect(neededPerMonth(goal({ due_on: null }), today)).toBeNull();
    expect(neededPerMonth(goal({ due_on: "2026-12-27" }), today)).toBeNull();
    expect(neededPerMonth(goal({ current: 8_000_000 }), today)).toBeNull();
    expect(goalText(goal({ due_on: null }), today)).toBe("আর ৳60,000 বাকি");
    expect(goalText(goal({ due_on: "2026-12-27" }), today)).toBe("আর ৳60,000 বাকি, তারিখ পার হয়ে গেছে");
    expect(goalText(goal({ current: 9_000_000 }), today)).toBe("লক্ষ্য পূরণ হয়েছে");
    expect(goalText(goal({ due_on: "2027-01-07" }), today)).toBe("আর ৳60,000 বাকি, হাতে ১০ দিন");
    expect(goalText(goal({}), today)).toContain("মাসে ৳10,000 লাগবে");
  });
});

describe("Contacts (M18)", () => {
  const person = (birth_month: number | null, birth_day: number | null, birth_year: number | null = null): Contact => ({
    id: "c",
    name: "Rahim",
    phone: null,
    relation: null,
    birth_month,
    birth_day,
    birth_year,
    note: null,
  });

  it("পরের জন্মদিন, বছর ঘুরে আর ২৯ ফেব্রুয়ারিও", () => {
    expect(nextBirthday(person(12, 28), today)).toBe("2026-12-28");
    expect(nextBirthday(person(12, 27), today)).toBe("2027-12-27");
    expect(nextBirthday(person(2, 29), today)).toBe("2027-02-28");
    expect(nextBirthday(person(2, 29), "2028-01-01")).toBe("2028-02-29");
    expect(nextBirthday(person(null, null), today)).toBeNull();
  });

  it("কথায়, বছর জানা থাকলে বয়স সহ", () => {
    expect(birthdayText(person(12, 28, 1998), today)).toBe("আজ জন্মদিন, ২৮ হলো");
    expect(birthdayText(person(12, 29, 1998), today)).toBe("কাল জন্মদিন, ২৮ হবে");
    expect(birthdayText(person(1, 1), today)).toBe("৪ দিন পরে জন্মদিন");
    expect(birthdayText(person(5, 12, 1998), today)).toMatch(/^জন্মদিন ১২ /);
    expect(birthdayText(person(null, null), today)).toBeNull();
  });

  it("Call-এর link-এ শুধু dial করার মতো চিহ্ন", () => {
    expect(telLink("+880 1700-000 000")).toBe("tel:+8801700000000");
    expect(telLink("(02) 555*1#")).toBe("tel:02555*1#");
  });
});

it("Habit (M16) কথায়, সপ্তাহ রবিবারে শুরু", () => {
  expect(weekStart(today)).toBe("2026-12-27");
  expect(weekStart("2026-12-27")).toBe("2026-12-27");
  expect(heatmapStart(today)).toBe("2026-08-16");
  const habit = (change: Partial<Habit>): Habit => ({
    id: "h",
    name: "হাঁটা",
    frequency: "daily",
    times_per_week: 1,
    archived_at: null,
    current_streak: 0,
    best_streak: 0,
    ...change,
  });
  const days = [
    { day: "2026-12-26", habit_ids: ["h"] }, // Saturday, the week before
    { day: "2026-12-27", habit_ids: ["h", "x"] },
    { day: "2026-12-28", habit_ids: ["x"] },
  ];
  expect(habitText(habit({}), days, today)).toBe("এখনো শুরু হয়নি");
  expect(habitText(habit({ best_streak: 4 }), days, today)).toBe("আবার শুরু করুন, সেরা ৪ দিন");
  expect(habitText(habit({ current_streak: 3, best_streak: 4 }), days, today)).toBe("টানা ৩ দিন, সেরা ৪ দিন");
  expect(habitText(habit({ frequency: "weekly", times_per_week: 3, current_streak: 2, best_streak: 2 }), days, today)).toBe(
    "এই সপ্তাহে ১/৩, টানা ২ সপ্তাহ, সেরা ২ সপ্তাহ",
  );
});

it("পড়ার সময় কথায় (M20)", () => {
  expect([0, 45, 60, 135].map(timeText)).toEqual(["০ মিনিট", "৪৫ মিনিট", "১ ঘণ্টা", "২ ঘণ্টা ১৫ মিনিট"]);
});

it("Form-এর সংখ্যা আর link", () => {
  const count = countInput(1, 7, "ভুল");
  expect(["৩", " 7 ", "0", "8", "2.5", "-1", "x", ""].map((text) => count.safeParse(text).data)).toEqual([3, 7, ...Array(6).fill(undefined)]);
  const link = optionalLinkInput();
  expect(link.parse("")).toBeNull();
  expect(link.parse("github.com/me/app")).toBe("https://github.com/me/app");
  expect(link.parse("http://example.com")).toBe("http://example.com/");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "https://me:secret@example.com", "localhost", "শুধু লেখা"]) {
    expect(link.safeParse(bad).success, bad).toBe(false);
  }
});
