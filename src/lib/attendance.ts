export const STATUSES = ["present", "absent", "late", "leave", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

export type Counts = { present: number; late: number; absent: number };
export type Rule = { target_percent: number; count_late: boolean };

/**
 * PRD M05: rate = (Present + Late) / (Present + Late + Absent). Leave and Cancelled are not in
 * `Counts` at all. When a place does not accept late, a late class counts as a missed one.
 */
export function attendanceRate({ present, late, absent }: Counts, { target_percent, count_late }: Rule) {
  const total = present + late + absent;
  const attended = present + (count_late ? late : 0);
  const percent = total === 0 ? null : (attended / total) * 100;
  const below = attended * 100 < target_percent * total;

  // Classes to attend in a row to reach the target. Null: one class was missed and the target is 100%.
  const needed = !below
    ? 0
    : target_percent === 100
      ? null
      : Math.ceil((target_percent * total - attended * 100) / (100 - target_percent));
  // Classes that can still be missed without falling below the target.
  const canMiss = below ? 0 : Math.floor((attended * 100) / target_percent) - total;

  return { total, attended, percent, below, needed, canMiss };
}
