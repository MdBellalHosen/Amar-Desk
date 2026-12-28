"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { isDate } from "@/lib/dates";
import { toLatinDigits } from "@/lib/digits";
import { countInput, noteInput } from "@/lib/form-input";
import { type ActionResult, SAVE_FAILED, saved } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

/** Empty, or a whole number in the range. */
const part = (min: number, max: number, message: string) =>
  z.union([z.literal("").transform(() => null), countInput(min, max, message)]);

const contactInput = z
  .strictObject({
    id: z.uuid().optional(),
    name: z.string().trim().min(1, "নাম দিন।").max(80, "নাম ৮০ অক্ষরের মধ্যে লিখুন।"),
    phone: z
      .string()
      .transform((text) => toLatinDigits(text).trim() || null)
      .refine((text) => text === null || /^[0-9+*#() -]{3,30}$/.test(text), "ফোন number-এ শুধু সংখ্যা, + আর - দিন।"),
    relation: z
      .string()
      .trim()
      .max(40, "সম্পর্ক ৪০ অক্ষরের মধ্যে লিখুন।")
      .transform((text) => text || null),
    birth_day: part(1, 31, "জন্মদিনের তারিখ ১ থেকে ৩১-এর মধ্যে দিন।"),
    birth_month: part(1, 12, "মাস বেছে নিন।"),
    birth_year: part(1900, 2200, "জন্মের বছর চার সংখ্যায় দিন, যেমন 1998।"),
    note: noteInput(),
  })
  .superRefine(({ birth_day, birth_month, birth_year }, context) => {
    const problem =
      (birth_day === null) !== (birth_month === null)
        ? "জন্মদিনের তারিখ আর মাস দুটোই দিন, বা দুটোই খালি রাখুন।"
        : birth_year !== null && birth_month === null
          ? "বছরের সঙ্গে তারিখ আর মাসও দিন।"
          : birth_month !== null &&
              !isDate(`${birth_year ?? 2000}-${String(birth_month).padStart(2, "0")}-${String(birth_day).padStart(2, "0")}`)
            ? "এই তারিখটা ওই মাসে নেই।"
            : undefined;
    if (problem) context.addIssue({ code: "custom", message: problem });
  });
export type ContactInput = z.input<typeof contactInput>;

export async function saveContact(input: ContactInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = contactInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, ...contact } = parsed.data;
  const supabase = await createClient();
  const { error } = id ? await supabase.from("contacts").update(contact).eq("id", id) : await supabase.from("contacts").insert(contact);
  return error ? { error: SAVE_FAILED } : saved();
}

export async function deleteContact(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").delete().eq("id", z.uuid().parse(input.id));
  return error ? { error: SAVE_FAILED } : saved();
}
