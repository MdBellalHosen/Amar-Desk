import "server-only";
import { cache } from "react";
import { rows } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Habit, HabitDay } from "./types";

/** Streaks are counted by the database, over every day there is. */
export const getHabits = cache(async (): Promise<Habit[]> => {
  const supabase = await createClient();
  const [habits, stats] = await Promise.all([
    rows<Omit<Habit, "current_streak" | "best_streak">>(
      supabase.from("habits").select("id,name,frequency,times_per_week,archived_at").order("created_at"),
    ),
    rows<{ habit_id: string; current_streak: number; best_streak: number }>(supabase.rpc("habit_stats")),
  ]);
  const statsOf = new Map(stats.map(({ habit_id, ...stat }) => [habit_id, stat]));
  return habits.map((habit) => ({ ...habit, ...(statsOf.get(habit.id) ?? { current_streak: 0, best_streak: 0 }) }));
});

export const getHabitDays = cache(async (from: string, to: string): Promise<HabitDay[]> => {
  const supabase = await createClient();
  return rows<HabitDay>(supabase.rpc("habit_days", { from_date: from, to_date: to }));
});
