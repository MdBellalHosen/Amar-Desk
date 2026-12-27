import "server-only";
import { cache } from "react";
import { addMonths, monthStart, todayInDhaka, weekdayOf } from "@/lib/dates";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { AttendanceRecord, Place, Slot } from "./types";

type Counts = Pick<Place, "present" | "late" | "absent">;

export const getPlaces = cache(async (): Promise<Place[]> => {
  const supabase = await createClient();
  const [places, counts] = await Promise.all([
    rows<Omit<Place, keyof Counts>>(
      supabase
        .from("attendance_places")
        .select("id,name,weekdays,sessions_per_day,target_percent,count_late,archived_at,created_at")
        .order("created_at"),
    ),
    rows<Counts & { place_id: string }>(supabase.rpc("attendance_counts")),
  ]);
  const countsOf = new Map(counts.map(({ place_id, ...count }) => [place_id, count]));
  return places.map((place) => ({ ...place, ...(countsOf.get(place.id) ?? { present: 0, late: 0, absent: 0 }) }));
});

const RECORD = "place_id,date,session_no,status";

export async function getMonthRecords(placeId: string, month: string): Promise<AttendanceRecord[]> {
  const supabase = await createClient();
  return rows<AttendanceRecord>(
    supabase
      .from("attendance_records")
      .select(RECORD)
      .eq("place_id", placeId)
      .gte("date", monthStart(month))
      .lt("date", monthStart(addMonths(month, 1)))
      .order("date")
      .order("session_no"),
  );
}

export async function getAllRecords(placeId: string): Promise<AttendanceRecord[]> {
  const supabase = await createClient();
  const all: AttendanceRecord[] = [];
  // Supabase returns at most 1000 rows per request.
  for (let from = 0; ; from += 1000) {
    const page = await rows<AttendanceRecord>(
      supabase
        .from("attendance_records")
        .select(RECORD)
        .eq("place_id", placeId)
        .order("date")
        .order("session_no")
        .range(from, from + 999),
    );
    all.push(...page);
    if (page.length < 1000) return all;
  }
}

/** Today's classes from the weekly routine, plus anything else already marked today. */
export const getTodaySlots = cache(async (): Promise<Slot[]> => {
  const today = todayInDhaka();
  const supabase = await createClient();
  const [places, records] = await Promise.all([
    getPlaces(),
    rows<AttendanceRecord>(supabase.from("attendance_records").select(RECORD).eq("date", today)),
  ]);
  return places
    .filter((place) => !place.archived_at)
    .flatMap((place) => {
      const marked = records.filter((record) => record.place_id === place.id);
      const planned = place.weekdays.includes(weekdayOf(today)) ? place.sessions_per_day : 0;
      const sessions = Math.max(planned, ...marked.map((record) => record.session_no));
      return Array.from({ length: sessions }, (_, i) => ({
        place_id: place.id,
        name: place.name,
        date: today,
        session_no: i + 1,
        sessions,
        status: marked.find((record) => record.session_no === i + 1)?.status ?? null,
      }));
    });
});
