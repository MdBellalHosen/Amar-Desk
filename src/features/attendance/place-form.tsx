"use client";

import { Plus, Settings2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { WEEKDAYS } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { archivePlace, savePlace } from "./actions";
import type { Place } from "./types";

export function PlaceButton({ place, first }: { place?: Place; first?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant={first ? "default" : "outline"} size={first ? "default" : "sm"}>
          {place ? <Settings2 aria-hidden /> : <Plus aria-hidden />}
          {place ? "Routine ও target" : "Class বা জায়গা যোগ করুন"}
        </Button>
      </SheetTrigger>
      <SheetContent title={place ? place.name : "নতুন class বা জায়গা"}>
        <PlaceForm place={place} onDone={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function PlaceForm({ place, onDone }: { place?: Place; onDone: () => void }) {
  const saving = useSubmit(savePlace, () => {
    toast(place ? "বদল save হয়েছে" : "যোগ হয়েছে");
    onDone();
  });
  const archiving = useSubmit(archivePlace, onDone);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    saving.submit({
      id: place?.id,
      name: String(form.get("name")),
      weekdays: form.getAll("weekday").map(Number),
      sessions_per_day: String(form.get("sessions")),
      target_percent: String(form.get("target")),
      count_late: form.get("count_late") === "on",
    });
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4">
      <Field label="নাম">
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            autoFocus={!place}
            autoComplete="off"
            maxLength={60}
            placeholder="যেমন CSE400 বা Office"
            defaultValue={place?.name}
          />
        )}
      </Field>
      <fieldset>
        <legend className="mb-1.5 font-medium">সপ্তাহে কোন কোন দিন</legend>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((name, day) => (
            <label
              key={name}
              className="relative grid min-h-11 place-items-center rounded-md border bg-card text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="checkbox"
                name="weekday"
                value={day}
                defaultChecked={place?.weekdays.includes(day)}
                className="sr-only"
              />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="দিনে কয়টা session">
          {(id) => (
            <Select id={id} name="sessions" defaultValue={place?.sessions_per_day ?? 1}>
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>
                  {toBanglaDigits(count)}টা
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Target %">
          {(id) => (
            <Input
              id={id}
              name="target"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              required
              defaultValue={place?.target_percent ?? 75}
            />
          )}
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="count_late"
          defaultChecked={place?.count_late ?? true}
          className="size-6 shrink-0 accent-primary"
        />
        Late হলেও উপস্থিত ধরব
      </label>
      <FormError>{saving.error ?? archiving.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || archiving.pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {place && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={saving.pending || archiving.pending}
          onClick={() => archiving.submit({ id: place.id, archived: !place.archived_at })}
        >
          {place.archived_at ? "Archive থেকে ফিরিয়ে আনুন" : "Archive করুন"}
        </Button>
      )}
    </form>
  );
}
