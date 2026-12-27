import { toBanglaDigits } from "@/lib/digits";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const STEPS = ["2FA", "নতুন password", "Master password", "Recovery key"];

export function SetupHeader({ step, title, children }: { step: 1 | 2 | 3 | 4; title: string; children: ReactNode }) {
  return (
    <header className="mb-6">
      <p className="text-muted-foreground">
        Setup, ধাপ {toBanglaDigits(step)}/{toBanglaDigits(STEPS.length)}
      </p>
      <ol aria-label="Setup-এর ধাপ" className="mt-2 mb-5 flex gap-1.5">
        {STEPS.map((name, index) => (
          <li
            key={name}
            aria-current={index + 1 === step ? "step" : undefined}
            className={cn("h-1.5 flex-1 rounded-full", index < step ? "bg-primary" : "bg-border")}
          >
            <span className="sr-only">{name}</span>
          </li>
        ))}
      </ol>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="mt-1 space-y-2 text-muted-foreground">{children}</div>
    </header>
  );
}
