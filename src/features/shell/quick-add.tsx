"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Choice } from "@/components/choice";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { MarkSlot } from "@/features/attendance/mark-slot";
import type { Slot } from "@/features/attendance/types";
import { EntryForm } from "@/features/money/entry-form";
import type { MoneyChoices } from "@/features/money/types";
import type { Project } from "@/features/projects/types";
import { TaskForm } from "@/features/tasks/task-form";

type QuickAddProps = { money: MoneyChoices; slots: Slot[]; hasPlaces: boolean; projects: Project[]; today: string };

const TABS = [
  { value: "money", label: "টাকা" },
  { value: "attendance", label: "Attendance" },
  { value: "task", label: "Task" },
] as const;

/** The + button. Opens on money with the keyboard ready: amount, category, save (PRD goal 1). */
export function QuickAdd({ money, slots, hasPlaces, projects, today }: QuickAddProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("money");
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="নতুন যোগ করুন"
        className="grid size-13 place-items-center rounded-full bg-accent text-accent-foreground transition-transform duration-150 active:scale-95 md:flex md:size-auto md:h-11 md:w-full md:gap-3 md:rounded-md md:px-3"
      >
        <Plus aria-hidden className="size-6 md:size-5" />
        <span className="hidden font-medium md:inline">যোগ করুন</span>
      </SheetTrigger>
      <SheetContent title="নতুন যোগ করুন">
        <Choice
          legend="কী যোগ করবেন"
          hideLegend
          name="quick-add"
          options={TABS}
          value={tab}
          onChange={setTab}
          className="mt-3 mb-5"
        />
        {tab === "money" &&
          (money.accounts.length > 0 ? (
            <EntryForm choices={money} today={today} onDone={close} />
          ) : (
            <GoTo href="/money" label="Account যোগ করুন">
              আগে একটা account লাগবে, যেমন Cash বা bKash।
            </GoTo>
          ))}
        {tab === "attendance" &&
          (slots.length > 0 ? (
            <div className="space-y-5">
              {slots.map((slot) => (
                <MarkSlot key={`${slot.place_id}-${slot.session_no}`} slot={slot} />
              ))}
            </div>
          ) : hasPlaces ? (
            <GoTo href="/attendance" label="অন্য দিনের হাজিরা দিন">
              Routine-এ আজ কোনো class নেই।
            </GoTo>
          ) : (
            <GoTo href="/attendance" label="Class যোগ করুন">
              আগে class বা office যোগ করে routine দিন।
            </GoTo>
          ))}
        {tab === "task" && <TaskForm today={today} projects={projects} onDone={close} />}
      </SheetContent>
    </Sheet>
  );
}

function GoTo({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">{children}</p>
      <SheetClose asChild>
        <Button asChild className="w-full">
          <Link href={href}>{label}</Link>
        </Button>
      </SheetClose>
    </div>
  );
}
