import "server-only";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Contact } from "./types";

const names = new Intl.Collator("bn");

export async function getContacts(): Promise<Contact[]> {
  const supabase = await createClient();
  const contacts = await rows<Contact>(
    supabase.from("contacts").select("id,name,phone,relation,birth_month,birth_day,birth_year,note").order("name"),
  );
  return contacts.sort((a, b) => names.compare(a.name, b.name));
}
