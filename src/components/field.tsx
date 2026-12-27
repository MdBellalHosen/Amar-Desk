"use client";

import { type ReactNode, useId } from "react";
import { Label } from "@/components/ui/label";

type FieldProps = { label: string; hint?: string; children: (id: string) => ReactNode; className?: string };

export function Field({ label, hint, children, className }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1.5">
        {label}
      </Label>
      {children(id)}
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}
