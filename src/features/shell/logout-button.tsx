"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { turnOff } from "@/features/notifications/browser";

/** After a logout this device should not show reminders either. */
export function LogoutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <form
      action={() =>
        startTransition(async () => {
          const tooLong = new Promise((resolve) => setTimeout(resolve, 3000));
          await Promise.race([turnOff().catch(() => {}), tooLong]);
          await signOut();
        })
      }
    >
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Logout হচ্ছে…" : "Logout করুন"}
      </Button>
    </form>
  );
}
