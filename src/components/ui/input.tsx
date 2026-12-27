import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// text-base is 16px. Anything smaller makes iOS zoom in on focus.
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-12 w-full min-w-0 rounded-md border border-input bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive disabled:opacity-55",
        className,
      )}
      {...props}
    />
  );
}
