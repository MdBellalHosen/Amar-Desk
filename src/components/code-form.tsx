"use client";

import { useActionState, useId } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/features/auth/actions";
import type { Factor } from "@/lib/auth/session";

type CodeFormProps = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  factors: Factor[];
  button: string;
  purpose?: "backup";
  /** Off while a QR code is showing: the phone keyboard would cover it. */
  autoFocus?: boolean;
};

const FACTOR_NAMES: Record<string, string> = { Main: "প্রধান", Backup: "Backup" };

export function CodeForm({ action, factors, button, purpose, autoFocus }: CodeFormProps) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      {factors.length === 1 ? (
        <input type="hidden" name="factorId" value={factors[0].id} />
      ) : (
        <fieldset>
          <legend className="mb-1.5 font-medium">কোন authenticator?</legend>
          <div className="grid grid-cols-2 gap-2">
            {factors.map((factor, index) => (
              <label
                key={factor.id}
                className="relative flex min-h-12 items-center justify-center rounded-md border border-input bg-card px-3 has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="factorId"
                  value={factor.id}
                  defaultChecked={index === 0}
                  className="sr-only"
                />
                {FACTOR_NAMES[factor.name] ?? factor.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {purpose && <input type="hidden" name="purpose" value={purpose} />}
      <div className="space-y-1.5">
        <Label htmlFor={id}>৬ সংখ্যার code</Label>
        <Input
          id={id}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          required
          maxLength={7}
          aria-invalid={Boolean(state.error)}
          aria-describedby={`${id}-error`}
          className="h-14 text-center text-2xl tracking-[0.35em] tabular-nums"
        />
      </div>
      <FormError id={`${id}-error`}>{state.error}</FormError>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "মেলানো হচ্ছে…" : button}
      </Button>
    </form>
  );
}
