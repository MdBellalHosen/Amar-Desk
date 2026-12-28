"use client";

import type { FormEvent } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";

/** Stops the browser's own submit and gives a reader for the fields by name. */
export function formText(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  return (name: string) => String(form.get(name) ?? "");
}

type Submit = { error?: string; pending: boolean };
type FormButtonsProps = {
  saving: Submit;
  save?: string;
  /** Only when there is something saved already that can be deleted. */
  remove?: Submit & { label: string; question: string; onConfirm: () => void };
};

/** What every form ends with: what went wrong, Save, and a delete that asks first. */
export function FormButtons({ saving, save = "Save করুন", remove }: FormButtonsProps) {
  const pending = saving.pending || Boolean(remove?.pending);
  return (
    <>
      <FormError>{saving.error ?? remove?.error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {saving.pending ? "Save হচ্ছে…" : save}
      </Button>
      {remove && <ConfirmButton label={remove.label} question={remove.question} disabled={pending} onConfirm={remove.onConfirm} />}
    </>
  );
}
