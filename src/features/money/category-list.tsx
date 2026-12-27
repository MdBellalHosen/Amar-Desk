"use client";

import { Plus, Tag } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { cn } from "@/lib/utils";
import { archiveCategory, saveCategory } from "./actions";
import type { Category } from "./types";

export function CategoryList({ kind, categories }: { kind: Category["kind"]; categories: Category[] }) {
  const [opened, setOpened] = useState<Category | "new">();
  const close = () => setOpened(undefined);
  return (
    <>
      <ul className="khata">
        {categories.map((category) => (
          <li key={category.id}>
            <Tag aria-hidden className="size-5 text-muted-foreground" />
            <button type="button" onClick={() => setOpened(category)} className="h-full w-full text-left">
              <span className={cn(category.archived_at && "text-muted-foreground line-through")}>{category.name}</span>
              {category.archived_at && <span className="text-sm text-muted-foreground"> (লুকানো)</span>}
            </button>
          </li>
        ))}
        <li>
          <Plus aria-hidden className="size-5 text-primary" />
          <button
            type="button"
            onClick={() => setOpened("new")}
            className="h-full w-full text-left font-medium text-primary"
          >
            নতুন category
          </button>
        </li>
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened === "new" ? "নতুন category" : opened.name}>
            <CategoryForm kind={kind} category={opened === "new" ? undefined : opened} onDone={close} />
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function CategoryForm({ kind, category, onDone }: { kind: Category["kind"]; category?: Category; onDone: () => void }) {
  const saving = useSubmit(saveCategory, onDone);
  const hiding = useSubmit(archiveCategory, onDone);
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        saving.submit({ id: category?.id, kind, name: String(new FormData(event.currentTarget).get("name")) });
      }}
    >
      <Field label="নাম">
        {(id) => (
          <Input id={id} name="name" required autoFocus autoComplete="off" maxLength={40} defaultValue={category?.name} />
        )}
      </Field>
      <FormError>{saving.error ?? hiding.error}</FormError>
      <Button type="submit" className="w-full" disabled={saving.pending || hiding.pending}>
        Save করুন
      </Button>
      {category && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={saving.pending || hiding.pending}
          onClick={() => hiding.submit({ id: category.id, archived: !category.archived_at })}
        >
          {category.archived_at ? "আবার দেখান" : "নতুন entry-তে আর দেখাবেন না"}
        </Button>
      )}
    </form>
  );
}
