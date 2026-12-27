import { friendlyDate, TIME_ZONE, todayInDhaka } from "@/lib/dates";
import { ACTIVITIES, type Activity } from "./log";
import type { ActivityRow } from "./queries";

const clock = new Intl.DateTimeFormat("bn-BD", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

export function ActivityList({ items }: { items: ActivityRow[] }) {
  const today = todayInDhaka();
  return (
    <ul className="divide-y border-y bg-card">
      {items.map((item) => {
        const time = new Date(item.created_at);
        return (
          <li key={item.id} className="px-4 py-2.5">
            {ACTIVITIES[item.action as Activity] ?? item.action}
            {item.entity && <span className="text-muted-foreground"> ({item.entity})</span>}
            <span className="block text-sm text-muted-foreground">
              {friendlyDate(todayInDhaka(time), today)} {clock.format(time)}, {item.device}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
