"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/query";

/** Runs a server action from a form or button and keeps its error next to it. */
export function useSubmit<Input>(action: (input: Input) => Promise<ActionResult>, onDone?: (result: ActionResult) => void) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function submit(input: Input) {
    startTransition(async () => {
      setError(undefined);
      try {
        const result = await action(input);
        if (result.error) setError(result.error);
        else onDone?.(result);
      } catch (failure) {
        unstable_rethrow(failure); // a redirect to the login page is not an error
        setError("Server-এ পৌঁছানো যাচ্ছে না। Internet দেখে আবার চাপুন।");
      }
    });
  }
  return { submit, error, setError, pending };
}
