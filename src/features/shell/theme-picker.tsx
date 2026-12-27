"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { saveTheme } from "@/features/auth/actions";
import type { Theme } from "@/lib/theme";

const OPTIONS = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

export function ThemePicker({ current }: { current: Theme }) {
  const [theme, setTheme] = useOptimistic(current);

  function choose(next: Theme) {
    startTransition(async () => {
      setTheme(next);
      document.documentElement.dataset.theme = next;
      await saveTheme(next);
    });
  }

  return (
    <div role="radiogroup" aria-labelledby="theme" className="grid grid-cols-3 gap-2">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <label
          key={value}
          className="relative flex min-h-18 flex-col items-center justify-center gap-1 rounded-md border bg-card px-2 text-center has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
        >
          <input
            type="radio"
            name="theme"
            value={value}
            checked={theme === value}
            onChange={() => choose(value)}
            className="sr-only"
          />
          <Icon aria-hidden className="size-5" />
          {label}
        </label>
      ))}
    </div>
  );
}
