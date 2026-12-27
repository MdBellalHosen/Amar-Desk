"use client";

import { useEffect } from "react";
import { toast } from "@/components/toast";
import { toBanglaDigits } from "@/lib/digits";
import { postRecurring } from "./actions";

/** On the page only while something is due. Opening the app is what writes the entries. */
export function RecurringPoster() {
  useEffect(() => {
    postRecurring()
      .then((count) => count > 0 && toast(`${toBanglaDigits(count)}টা recurring entry যোগ হয়েছে`))
      .catch(() => {
        // Still due, so the next page tries again.
      });
  }, []);
  return null;
}
