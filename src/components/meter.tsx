import { cn } from "@/lib/utils";

type MeterProps = {
  /** What a screen reader says: the name, and the state in words. */
  label: string;
  text: string;
  value: number;
  max: number;
  /** Colour follows the state, and the page always says the same in words next to it. */
  tone?: "ok" | "near" | "over";
};

const TONES = { ok: "bg-primary", near: "bg-(--chart-expense)", over: "bg-destructive" };

export function Meter({ label, text, value, max, tone = "ok" }: MeterProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={text}
      className="h-2 overflow-hidden rounded-full bg-border"
    >
      {/* At least a sliver, so "a little" never looks like "nothing". */}
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", TONES[tone])}
        style={{ width: `${share === 0 ? 0 : Math.max(2, share * 100)}%` }}
      />
    </div>
  );
}
