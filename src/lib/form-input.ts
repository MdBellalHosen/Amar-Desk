import { z } from "zod";
import { isDate } from "./dates";
import { parseTaka } from "./money";

// The pieces that forms share. Each one turns what was typed into what the database keeps.

export const amountInput = z.string().transform((text, context) => {
  const minor = parseTaka(text);
  if (minor) return minor;
  context.addIssue({ code: "custom", message: "টাকার পরিমাণ ঠিক করে লিখুন, যেমন 250 বা 250.50।" });
  return z.NEVER;
});

export const dayInput = z.string().refine(isDate, "তারিখ ঠিক করে দিন।");

const emptyToNull = (text: string) => text || null;

export const optionalDayInput = z
  .string()
  .transform(emptyToNull)
  .refine((text) => text === null || isDate(text), "তারিখ ঠিক করে দিন।");

export const optionalIdInput = z.string().transform(emptyToNull).pipe(z.uuid().nullable());

export const noteInput = (max = 500, spoken = "৫০০") =>
  z.string().trim().max(max, `Note ${spoken} অক্ষরের মধ্যে লিখুন।`).transform(emptyToNull);
