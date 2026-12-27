import { Ban, Check, Clock, type LucideIcon, Plane, X } from "lucide-react";
import type { Status } from "@/lib/attendance";
import { cn } from "@/lib/utils";

const ICONS: Record<Status, LucideIcon> = { present: Check, absent: X, late: Clock, leave: Plane, cancelled: Ban };
const COLORS: Record<Status, string> = {
  present: "text-primary",
  absent: "text-destructive",
  late: "text-foreground",
  leave: "text-muted-foreground",
  cancelled: "text-muted-foreground",
};

/** A different shape for each status, so colour is never the only difference (PRD M07). */
export function StatusIcon({ status, plain, className }: { status: Status; plain?: boolean; className?: string }) {
  const Icon = ICONS[status];
  return <Icon aria-hidden strokeWidth={2.5} className={cn("size-4.5 shrink-0", !plain && COLORS[status], className)} />;
}
