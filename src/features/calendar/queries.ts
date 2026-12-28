import "server-only";
import { addDays, addMonths, monthStart } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { CalendarEvent } from "./types";

export async function getCalendar(month: string): Promise<CalendarEvent[]> {
  const supabase = await createClient();
  return rows<CalendarEvent>(
    supabase.rpc("calendar_events", {
      from_date: monthStart(month),
      to_date: addDays(monthStart(addMonths(month, 1)), -1),
    }),
  );
}
