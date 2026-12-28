"use client";

import { ScanFace } from "lucide-react";
import { useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { turnOffLock, turnOnLock } from "./actions";
import { faceProblem, hasFaceOrFinger, makeLockKey } from "./browser";

async function turnOn() {
  let key: Awaited<ReturnType<typeof makeLockKey>>;
  try {
    key = await makeLockKey();
  } catch (error) {
    return { error: faceProblem(error) };
  }
  return turnOnLock(key);
}

/** On or off for this device only. Every phone and browser has its own. */
export function LockSwitch({ on }: { on: boolean }) {
  const [possible, setPossible] = useState<boolean>();
  useEffect(() => {
    let current = true;
    void hasFaceOrFinger().then((answer) => current && setPossible(answer));
    return () => {
      current = false;
    };
  }, []);
  const start = useSubmit(turnOn, () => toast("Face ID lock চালু হয়েছে"));
  const stop = useSubmit(turnOffLock, () => toast("Face ID lock বন্ধ হয়েছে"));

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        {on
          ? "এই device-এ app খুলতে Face ID বা fingerprint লাগে। অন্য app-এ গিয়ে ১ মিনিটের মধ্যে ফিরলে আর চায় না।"
          : possible === false
            ? "এই browser-এ Face ID বা fingerprint পাওয়া যাচ্ছে না।"
            : "চালু করলে এই device-এ app খুলতে আপনার মুখ বা আঙুল লাগবে। Face ID না মিললে iPhone নিজের passcode চায়।"}
      </p>
      {on ? (
        <Button size="sm" variant="ghost" disabled={stop.pending} onClick={() => stop.submit(undefined)}>
          এই device-এ বন্ধ করুন
        </Button>
      ) : (
        possible && (
          <Button size="sm" disabled={start.pending} onClick={() => start.submit(undefined)}>
            <ScanFace aria-hidden /> {start.pending ? "অপেক্ষা…" : "Face ID lock চালু করুন"}
          </Button>
        )
      )}
      <FormError>{start.error ?? stop.error}</FormError>
    </div>
  );
}
