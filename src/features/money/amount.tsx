import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Amount({ minor, hidden, className }: { minor: number; hidden?: boolean; className?: string }) {
  return (
    <span className={cn("tabular-nums", className)}>
      {hidden ? (
        <>
          <span aria-hidden>৳••••</span>
          <span className="sr-only">লুকানো</span>
        </>
      ) : (
        formatTaka(minor)
      )}
    </span>
  );
}
