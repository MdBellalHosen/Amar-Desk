"use client";

import { ScanFace } from "lucide-react";
import { useEffect, useRef } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { openLock } from "./actions";
import { askFace, faceProblem } from "./browser";

export function LockScreen({ id, challenge, to }: { id: string; challenge: string; to: string }) {
  const { submit, error, pending } = useSubmit(async ({ quiet }: { quiet: boolean }) => {
    let signed: Awaited<ReturnType<typeof askFace>>;
    try {
      signed = await askFace(id, challenge);
    } catch (problem) {
      return quiet ? {} : { error: faceProblem(problem) }; // it was not asked for by a tap
    }
    return openLock({ answer: signed, to });
  });

  // A phone lets a page ask once by itself, so most of the time no tap is needed.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    submit({ quiet: true });
  });

  return (
    <div className="space-y-4">
      <Button className="w-full" disabled={pending} onClick={() => submit({ quiet: false })}>
        <ScanFace aria-hidden /> {pending ? "অপেক্ষা…" : "Face ID দিয়ে খুলুন"}
      </Button>
      <FormError>{error}</FormError>
    </div>
  );
}
