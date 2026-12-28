import { z } from "zod";
import { isDate } from "./dates";
import { toLatinDigits } from "./digits";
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

/** Whole numbers. A Bangla keyboard types ০-৯. */
export const countInput = (min: number, max: number, message: string) =>
  z.string().transform((text, context) => {
    const digits = toLatinDigits(text).replace(/[,\s]/g, "");
    const value = Number(digits);
    if (/^\d{1,9}$/.test(digits) && value >= min && value <= max) return value;
    context.addIssue({ code: "custom", message });
    return z.NEVER;
  });

/** "github.com/me/app" is fine too. Null when empty. Only http and https links are ever kept. */
export const optionalLinkInput = (max = 490) =>
  z
    .string()
    .trim()
    .max(max, "Link অনেক বড়।")
    .transform((text, context) => {
      if (!text) return null;
      const address = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
      const url = URL.canParse(address) ? new URL(address) : null;
      if (url && /^https?:$/.test(url.protocol) && url.hostname.includes(".") && !url.username) return url.href;
      context.addIssue({ code: "custom", message: "Link ঠিক করে দিন, যেমন github.com/নাম/project।" });
      return z.NEVER;
    });
