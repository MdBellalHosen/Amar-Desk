import { attendanceRate } from "@/lib/attendance";
import { toBanglaDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";
import type { Place } from "./types";

const percentText = (percent: number) => `${toBanglaDigits(Math.floor(percent * 10) / 10)}%`;

/** Rounded down, so 74.96% never shows as reaching a 75% target. */
export function RateNumber({ place, className }: { place: Place; className?: string }) {
  const { percent, below } = attendanceRate(place, place);
  return (
    <span className={cn("font-semibold tabular-nums", below && "text-destructive", className)}>
      {percent === null ? "—" : percentText(percent)}
    </span>
  );
}

export function rateMessage(place: Place): string {
  const { total, below, needed, canMiss } = attendanceRate(place, place);
  const target = `${toBanglaDigits(place.target_percent)}%`;
  if (total === 0) return "এখনো কোনো class হয়নি";
  if (below) {
    return needed === null
      ? `${target}-এ আর পৌঁছানো যাবে না, একটা class বাদ গেছে`
      : `${target}-এ পৌঁছাতে টানা আর ${toBanglaDigits(needed)}টা class লাগবে`;
  }
  return canMiss === 0
    ? `${target} ঠিক আছে, কিন্তু আর একটাও বাদ দেওয়া যাবে না`
    : `${target} ঠিক আছে, আর ${toBanglaDigits(canMiss)}টা বাদ গেলেও থাকবে`;
}
