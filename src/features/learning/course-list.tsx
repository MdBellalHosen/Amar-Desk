"use client";

import { Check, ExternalLink, GraduationCap, X } from "lucide-react";
import { useEffect, useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { FormButtons, formText } from "@/components/form-parts";
import { Meter } from "@/components/meter";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { archiveCourse, deleteCourse, deleteStudyLog, logStudy, recentStudy, saveCourse } from "./actions";
import { type Course, courseText, isFinished, type StudyLog, timeText } from "./types";

export function CourseList({ courses, today }: { courses: Course[]; today: string }) {
  const [opened, setOpened] = useState<{ course: Course; studying: boolean }>();
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {courses.map((course) => {
          const finished = isFinished(course);
          const Icon = finished ? Check : GraduationCap;
          return (
            <li key={course.id}>
              <Icon aria-hidden className="size-5 text-primary" />
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setOpened({ course, studying: false })} className="min-w-0 flex-1 text-left">
                  <span className="block truncate">{course.title}</span>
                  {course.lessons_total !== null && (
                    <span aria-hidden className="my-1.5 block">
                      <Meter label={course.title} text={courseText(course)} value={course.lessons_done} max={course.lessons_total} />
                    </span>
                  )}
                  <span className="block text-sm text-muted-foreground">
                    {finished && "শেষ হয়েছে, "}
                    {courseText(course)}
                  </span>
                </button>
                {!finished && !course.archived_at && (
                  <Button size="sm" variant="outline" aria-label={`${course.title}: পড়া লিখুন`} onClick={() => setOpened({ course, studying: true })}>
                    পড়লাম
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.course.title}>
            <div className="mt-4">
              {opened.studying ? (
                <StudyForm course={opened.course} today={today} onDone={close} />
              ) : (
                <>
                  {opened.course.url && (
                    <Button asChild variant="outline" className="mb-4 w-full">
                      <a href={opened.course.url} target="_blank" rel="noreferrer">
                        <ExternalLink aria-hidden /> Course খুলুন
                      </a>
                    </Button>
                  )}
                  <RecentStudy courseId={opened.course.id} today={today} />
                  <CourseForm course={opened.course} onDone={close} />
                </>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export const AddCourse = () => (
  <AddSheet label="Course যোগ করুন" title="নতুন course">
    {(close) => <CourseForm onDone={close} />}
  </AddSheet>
);

function StudyForm({ course, today, onDone }: { course: Course; today: string; onDone: () => void }) {
  const saving = useSubmit(logStudy, () => {
    toast("পড়া লেখা হয়েছে");
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        saving.submit({ id: course.id, minutes: text("minutes"), lessons: text("lessons"), studied_on: text("studied_on") });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="কত মিনিট">
          {(id) => (
            <Input id={id} name="minutes" autoFocus inputMode="numeric" autoComplete="off" className="h-14 text-2xl font-semibold tabular-nums" />
          )}
        </Field>
        <Field label="কয়টা lesson শেষ">
          {(id) => (
            <Input
              id={id}
              name="lessons"
              inputMode="numeric"
              autoComplete="off"
              defaultValue="1"
              className="h-14 text-2xl font-semibold tabular-nums"
            />
          )}
        </Field>
      </div>
      <Field label="কবে">{(id) => <Input id={id} name="studied_on" type="date" required max={today} defaultValue={today} />}</Field>
      <FormButtons saving={saving} />
    </form>
  );
}

/** Fetched when the sheet opens, so the page itself stays light. */
function RecentStudy({ courseId, today }: { courseId: string; today: string }) {
  const [logs, setLogs] = useState<StudyLog[]>([]);
  const [asking, setAsking] = useState<string>();
  const { submit, error, pending } = useSubmit(deleteStudyLog, () => {
    setLogs((now) => now.filter((log) => log.id !== asking));
    toast("মোছা হয়েছে");
  });
  useEffect(() => {
    let current = true;
    void recentStudy({ id: courseId })
      .then((found) => current && setLogs(found))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [courseId]);
  if (logs.length === 0) return null;
  return (
    <section aria-label="সম্প্রতি পড়া" className="mb-5">
      <ul className="divide-y rounded-md border bg-card">
        {logs.map((log) => {
          const what = [log.minutes > 0 && timeText(log.minutes), log.lessons > 0 && `${toBanglaDigits(log.lessons)}টা lesson`].filter(Boolean).join(", ");
          return (
            <li key={log.id} className="flex min-h-12 items-center gap-2 pr-1 pl-3">
              <span className="flex-1">
                {what} <span className="text-sm text-muted-foreground">{friendlyDate(log.studied_on, today)}</span>
              </span>
              {asking === log.id ? (
                <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => submit({ id: log.id })}>
                  হ্যাঁ, মুছুন
                </Button>
              ) : (
                <Button size="icon" variant="ghost" aria-label={`${friendlyDate(log.studied_on, today)}, ${what}: মুছুন`} onClick={() => setAsking(log.id)}>
                  <X aria-hidden />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <FormError>{error}</FormError>
    </section>
  );
}

function CourseForm({ course, onDone }: { course?: Course; onDone: () => void }) {
  const saving = useSubmit(saveCourse, () => {
    toast(course ? "বদল save হয়েছে" : "Course যোগ হয়েছে");
    onDone();
  });
  const archiving = useSubmit(archiveCourse, onDone);
  const deleting = useSubmit(deleteCourse, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        saving.submit({
          id: course?.id,
          title: text("title"),
          url: text("url"),
          lessons_total: text("lessons_total"),
          lessons_before: text("lessons_before"),
          note: text("note"),
        });
      }}
    >
      <Field label="কী শিখছেন">
        {(id) => (
          <Input id={id} name="title" required maxLength={120} autoComplete="off" autoFocus={!course} defaultValue={course?.title} placeholder="Course বা বইয়ের নাম" />
        )}
      </Field>
      <Field label="Link">
        {(id) => (
          <Input id={id} name="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={course?.url ?? ""} />
        )}
      </Field>
      <div className="grid grid-cols-2 items-end gap-3">
        <Field label="মোট lesson">
          {(id) => (
            <Input id={id} name="lessons_total" inputMode="numeric" autoComplete="off" placeholder="জানা না থাকলে খালি" defaultValue={course?.lessons_total ?? ""} />
          )}
        </Field>
        <Field label="আগে শেষ করা">
          {(id) => (
            <Input id={id} name="lessons_before" inputMode="numeric" autoComplete="off" placeholder="0" defaultValue={course?.lessons_before || ""} />
          )}
        </Field>
      </div>
      <Field label="Note">
        {(id) => <Input id={id} name="note" autoComplete="off" maxLength={500} defaultValue={course?.note ?? ""} />}
      </Field>
      <FormButtons
        saving={saving}
        remove={
          course && {
            ...deleting,
            label: "Course মুছুন",
            question: "Course আর এর সব পড়ার হিসাব মুছে যাবে। মুছবেন?",
            onConfirm: () => deleting.submit({ id: course.id }),
          }
        }
      />
      {course && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={archiving.pending}
          onClick={() => archiving.submit({ id: course.id, archived: !course.archived_at })}
        >
          {course.archived_at ? "আবার শুরু করুন" : "তুলে রাখুন"}
        </Button>
      )}
    </form>
  );
}
