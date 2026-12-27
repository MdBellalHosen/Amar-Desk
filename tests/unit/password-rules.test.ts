import { describe, expect, it } from "vitest";
import { isAcceptablePassword, passwordStrength } from "@/lib/password-rules";

describe("password-এর নিয়ম", () => {
  it.each(["", "Ab1!", "aaaaaaaaaaaaaaaa", "123456789012345", "abcabcabcabcabc", "abcdefghijklmnop"])(
    "দুর্বল password নেয় না: %j",
    (password) => expect(isAcceptablePassword(password)).toBe(false),
  );

  it.each(["correct horse battery staple", "tG7!pQ2#vX9m", "নীল নৌকা ভাসে রাতের নদীতে"])(
    "ভালো password নেয়: %j",
    (password) => expect(isAcceptablePassword(password)).toBe(true),
  );

  it("১২ অক্ষরের কম হলে আলাদা করে বলে", () => {
    expect(passwordStrength("tG7!pQ2#vX9")).toBe("short");
  });
});
