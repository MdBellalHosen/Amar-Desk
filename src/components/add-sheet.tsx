"use client";

import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";

type AddSheetProps = { label: string; title: string; children: (close: () => void) => ReactNode };

/** The green button at the top of a list, and the form it opens. */
export function AddSheet({ label, title, children }: AddSheetProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> {label}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={title}>
          <div className="mt-4">{children(() => setOpen(false))}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
