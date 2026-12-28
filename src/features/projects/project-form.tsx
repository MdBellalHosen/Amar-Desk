"use client";

import { Pencil, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useSubmit } from "@/components/use-submit";
import { archiveProject, deleteProject, saveProject } from "./actions";
import type { Project } from "./types";

/** Without a project: the button that adds one. With one: the button that changes it. */
export function ProjectButton({ project }: { project?: Project }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {project ? (
        <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => setOpen(true)}>
          <Pencil aria-hidden /> Project বদলান
        </Button>
      ) : (
        <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
          <Plus aria-hidden /> Project যোগ করুন
        </Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={project ? "Project বদলান" : "নতুন project"}>
          <ProjectForm project={project} onDone={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

function ProjectForm({ project, onDone }: { project?: Project; onDone: () => void }) {
  const saving = useSubmit(saveProject, () => {
    toast(project ? "বদল save হয়েছে" : "Project যোগ হয়েছে");
    onDone();
  });
  const archiving = useSubmit(archiveProject, onDone);
  const deleting = useSubmit(deleteProject);
  const pending = saving.pending || archiving.pending || deleting.pending;

  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        saving.submit({
          id: project?.id,
          name: text("name"),
          note: text("note"),
          repo_url: text("repo_url"),
          live_url: text("live_url"),
        });
      }}
    >
      <Field label="নাম">
        {(id) => (
          <Input id={id} name="name" required maxLength={80} autoComplete="off" autoFocus={!project} defaultValue={project?.name} />
        )}
      </Field>
      <Field label="GitHub link">
        {(id) => (
          <Input
            id={id}
            name="repo_url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={project?.repo_url ?? ""}
            placeholder="github.com/নাম/project"
          />
        )}
      </Field>
      <Field label="Live link">
        {(id) => (
          <Input
            id={id}
            name="live_url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={project?.live_url ?? ""}
          />
        )}
      </Field>
      <Field label="Note">
        {(id) => <Textarea id={id} name="note" maxLength={2000} defaultValue={project?.note ?? ""} />}
      </Field>
      <FormError>{saving.error ?? archiving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={pending}>
        {saving.pending ? "Save হচ্ছে…" : "Save করুন"}
      </Button>
      {project && (
        <>
          <Button
            variant="ghost"
            className="w-full"
            disabled={pending}
            onClick={() => archiving.submit({ id: project.id, archived: !project.archived_at })}
          >
            {project.archived_at ? "আবার চালু করুন" : "শেষ হয়েছে, তুলে রাখুন"}
          </Button>
          <ConfirmButton
            label="Project মুছুন"
            question="Project মুছে যাবে, কিন্তু এর কাজগুলো Tasks-এ থাকবে। মুছবেন?"
            disabled={pending}
            onConfirm={() => deleting.submit({ id: project.id })}
          />
        </>
      )}
    </form>
  );
}
