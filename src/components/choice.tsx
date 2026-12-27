import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Option<Value extends string> = { value: Value; label: ReactNode };

type ChoiceProps<Value extends string> = {
  legend: string;
  hideLegend?: boolean;
  name: string;
  options: readonly Option<Value>[];
  value: Value | "";
  onChange: (value: Value) => void;
  /** row: equal widths side by side. wrap: as wide as the words, on as many lines as needed. */
  layout?: "row" | "wrap";
  className?: string;
};

/** Pick one of a few. Real radio buttons underneath, so the keyboard and VoiceOver work. */
export function Choice<Value extends string>({
  legend,
  hideLegend,
  name,
  options,
  value,
  onChange,
  layout = "row",
  className,
}: ChoiceProps<Value>) {
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className={hideLegend ? "sr-only" : "mb-1.5 font-medium"}>{legend}</legend>
      <div className={layout === "row" ? "flex gap-1.5" : "flex flex-wrap gap-1.5"}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "relative flex min-h-11 items-center justify-center gap-1.5 rounded-md border bg-card px-3 text-center leading-tight transition-colors has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
              layout === "row" && "min-w-0 flex-1 px-1.5",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
