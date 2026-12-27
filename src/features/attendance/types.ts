import type { Status } from "@/lib/attendance";

export type Place = {
  id: string;
  name: string;
  weekdays: number[];
  sessions_per_day: number;
  target_percent: number;
  count_late: boolean;
  archived_at: string | null;
  created_at: string;
  present: number;
  late: number;
  absent: number;
};

export type AttendanceRecord = { place_id: string; date: string; session_no: number; status: Status };

/** One class to mark: a place, a day and a session, with its status if it has one. */
export type Slot = { place_id: string; name: string; date: string; session_no: number; sessions: number; status: Status | null };

export const STATUS_LABELS: Record<Status, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  leave: "Leave",
  cancelled: "Cancelled",
};
