"use client";

import { Check, Target } from "lucide-react";
import { useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Choice } from "@/components/choice";
import { Field } from "@/components/field";
import { FormButtons, formText } from "@/components/form-parts";
import { Meter } from "@/components/meter";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { takaInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { addToGoal, deleteGoal, saveGoal, takeFromGoal } from "./actions";
import { type Goal, goalAmount, type GoalKind, goalText } from "./types";

const KINDS = [
  { value: "money", label: "টাকা জমানো" },
  { value: "count", label: "সংখ্যায় মাপা" },
] as const;

export function GoalList({ goals, today }: { goals: Goal[]; today: string }) {
  const [opened, setOpened] = useState<{ goal: Goal; adding: boolean }>();
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {goals.map((goal) => {
          const reached = goal.current >= goal.target;
          const text = goalText(goal, today);
          const late = !reached && goal.due_on !== null && goal.due_on < today;
          return (
            <li key={goal.id}>
              {reached ? (
                <Check aria-hidden className="size-5 text-primary" />
              ) : (
                <Target aria-hidden className="size-5 text-primary" />
              )}
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setOpened({ goal, adding: false })} className="min-w-0 flex-1 text-left">
                  <span className="block truncate">{goal.title}</span>
                  <span aria-hidden className="my-1.5 block">
                    <Meter label={goal.title} text={text} value={goal.current} max={goal.target} />
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    <span className="tabular-nums">
                      {goalAmount(goal, goal.current)} / {goalAmount(goal, goal.target)}
                    </span>
                    <span className={cn("block", late && "text-destructive")}>{text}</span>
                  </span>
                </button>
                {!reached && (
                  <Button size="sm" variant="outline" aria-label={`${goal.title}: যোগ করুন`} onClick={() => setOpened({ goal, adding: true })}>
                    যোগ
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.goal.title}>
            <div className="mt-4">
              {opened.adding ? <AddForm goal={opened.goal} onDone={close} /> : <GoalForm goal={opened.goal} onDone={close} />}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export const AddGoal = () => (
  <AddSheet label="লক্ষ্য যোগ করুন" title="নতুন লক্ষ্য">
    {(close) => <GoalForm onDone={close} />}
  </AddSheet>
);

const big = "h-14 text-2xl font-semibold tabular-nums";

function AddForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const change = { id: goal.id, kind: goal.kind, amount };
  const saving = useSubmit(addToGoal, () => {
    toast("যোগ হয়েছে", () => void takeFromGoal(change));
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        saving.submit(change);
      }}
    >
      <Field
        label={goal.kind === "money" ? "কত টাকা জমল" : `কত ${goal.unit ?? ""} হলো`}
        hint={goal.kind === "money" ? "এটা শুধু লক্ষ্যের হিসাব। Account-এর balance বদলায় না।" : undefined}
      >
        {(id) => (
          <Input
            id={id}
            required
            autoFocus
            inputMode={goal.kind === "money" ? "decimal" : "numeric"}
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={big}
          />
        )}
      </Field>
      <FormButtons saving={saving} save="যোগ করুন" />
    </form>
  );
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? "money");
  const saving = useSubmit(saveGoal, () => {
    toast(goal ? "বদল save হয়েছে" : "লক্ষ্য যোগ হয়েছে");
    onDone();
  });
  const deleting = useSubmit(deleteGoal, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  const shown = (value?: number) => (value === undefined ? "" : goal?.kind === "money" ? takaInput(value) : String(value));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        const shared = {
          id: goal?.id,
          title: text("title"),
          target: text("target"),
          current: text("current"),
          due_on: text("due_on"),
          note: text("note"),
        };
        saving.submit(kind === "money" ? { ...shared, kind, unit: "" } : { ...shared, kind, unit: text("unit") });
      }}
    >
      <Field label="লক্ষ্যটা কী">
        {(id) => (
          <Input
            id={id}
            name="title"
            required
            maxLength={100}
            autoComplete="off"
            autoFocus={!goal}
            defaultValue={goal?.title}
            placeholder={kind === "money" ? "যেমন নতুন laptop" : "যেমন বছরে ১২টা বই পড়া"}
          />
        )}
      </Field>
      {!goal && <Choice legend="ধরন" hideLegend name="kind" options={KINDS} value={kind} onChange={setKind} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label={kind === "money" ? "মোট কত টাকা" : "মোট কত"}>
          {(id) => <Input id={id} name="target" required inputMode="decimal" autoComplete="off" defaultValue={shown(goal?.target)} />}
        </Field>
        <Field label="এখন পর্যন্ত">
          {(id) => (
            <Input id={id} name="current" inputMode="decimal" autoComplete="off" placeholder="0" defaultValue={shown(goal?.current)} />
          )}
        </Field>
        {kind === "count" && (
          <Field label="একক">
            {(id) => <Input id={id} name="unit" maxLength={20} autoComplete="off" placeholder="যেমন বই" defaultValue={goal?.unit ?? ""} />}
          </Field>
        )}
        <Field label="শেষ তারিখ">
          {(id) => <Input id={id} name="due_on" type="date" defaultValue={goal?.due_on ?? ""} />}
        </Field>
      </div>
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={goal?.note ?? ""} />}
      </Field>
      <FormButtons
        saving={saving}
        remove={
          goal && {
            ...deleting,
            label: "লক্ষ্য মুছুন",
            question: "এই লক্ষ্য আর এর হিসাব মুছে যাবে। মুছবেন?",
            onConfirm: () => deleting.submit({ id: goal.id }),
          }
        }
      />
    </form>
  );
}
