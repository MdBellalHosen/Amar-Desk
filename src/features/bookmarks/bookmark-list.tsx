"use client";

import { Check, Pencil } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Choice } from "@/components/choice";
import { Field } from "@/components/field";
import { FormButtons, formText } from "@/components/form-parts";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { matches, searchable } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { deleteBookmark, markRead, saveBookmark } from "./actions";
import { type Bookmark, siteName } from "./types";

/** The title opens the page. The circle marks it as read, and it moves to the other list. */
export function BookmarkList({ bookmarks }: { bookmarks: Bookmark[] }) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [opened, setOpened] = useState<Bookmark>();
  const [moved, move] = useOptimistic<string[], string>([], (now, id) => [...now, id]);
  const tags = [...new Set(bookmarks.flatMap((bookmark) => bookmark.tags))].sort();
  const shown = bookmarks.filter(
    (bookmark) =>
      !moved.includes(bookmark.id) &&
      (!tag || bookmark.tags.includes(tag)) &&
      matches(searchable(bookmark.title, bookmark.url, ...bookmark.tags), query),
  );
  const close = () => setOpened(undefined);

  function toggle(bookmark: Bookmark) {
    const read = !bookmark.read_at;
    startTransition(async () => {
      move(bookmark.id);
      const result = await markRead({ id: bookmark.id, read }).catch(() => ({ error: "Server-এ পৌঁছানো যাচ্ছে না।" }));
      if (result.error) toast(result.error);
      else toast(read ? "পড়া হয়েছে" : "আবার পড়ার তালিকায়", () => void markRead({ id: bookmark.id, read: !read }));
    });
  }

  return (
    <>
      <div className="mb-4 space-y-3 px-4 md:px-0">
        <Input
          type="search"
          aria-label="Bookmark খুঁজুন"
          placeholder="শিরোনাম, site বা tag"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {tags.length > 0 && (
          <Choice
            legend="Tag"
            hideLegend
            name="tag"
            layout="wrap"
            options={[{ value: "", label: "সব" }, ...tags.map((name) => ({ value: name, label: `#${name}` }))]}
            value={tag}
            onChange={setTag}
          />
        )}
      </div>
      {shown.length === 0 && <p className="px-4 text-muted-foreground md:px-0">মেলেনি।</p>}
      <ul className="khata">
        {shown.map((bookmark) => (
          <li key={bookmark.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={Boolean(bookmark.read_at)}
              aria-label={`${bookmark.title}: পড়া হয়েছে`}
              onClick={() => toggle(bookmark)}
              className="grid size-11 place-items-center"
            >
              <span
                className={cn("grid size-6 place-items-center rounded-full border-2 border-input", bookmark.read_at && "border-primary bg-primary")}
              >
                {bookmark.read_at && <Check aria-hidden strokeWidth={3} className="size-4 text-primary-foreground" />}
              </span>
            </button>
            <div className="flex items-center gap-1 pr-1!">
              <a href={bookmark.url} target="_blank" rel="noreferrer" className="min-h-11 min-w-0 flex-1 content-center">
                <span className="line-clamp-2">{bookmark.title}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {[siteName(bookmark.url), ...bookmark.tags.map((name) => `#${name}`)].join("  ")}
                </span>
              </a>
              <Button size="icon" variant="ghost" className="text-muted-foreground" aria-label={`${bookmark.title}: বদলান`} onClick={() => setOpened(bookmark)}>
                <Pencil aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title="Bookmark বদলান">
            <div className="mt-4">
              <BookmarkForm bookmark={opened} onDone={close} />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

export const AddBookmark = () => (
  <AddSheet label="Link রাখুন" title="নতুন bookmark">
    {(close) => <BookmarkForm onDone={close} />}
  </AddSheet>
);

function BookmarkForm({ bookmark, onDone }: { bookmark?: Bookmark; onDone: () => void }) {
  const saving = useSubmit(saveBookmark, ({ notice }) => {
    toast(notice ?? (bookmark ? "বদল save হয়েছে" : "রাখা হয়েছে"));
    onDone();
  });
  const deleting = useSubmit(deleteBookmark, () => {
    toast("মোছা হয়েছে");
    onDone();
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        const text = formText(event);
        saving.submit({ id: bookmark?.id, url: text("url"), title: text("title"), tags: text("tags") });
      }}
    >
      <Field label="Link">
        {(id) => (
          <Input
            id={id}
            name="url"
            required
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={!bookmark}
            defaultValue={bookmark?.url}
          />
        )}
      </Field>
      <Field label="শিরোনাম" hint={bookmark ? undefined : "খালি রাখলে page থেকে নিজে আনব।"}>
        {(id) => <Input id={id} name="title" maxLength={200} autoComplete="off" defaultValue={bookmark?.title} />}
      </Field>
      <Field label="Tag">
        {(id) => <Input id={id} name="tags" autoComplete="off" placeholder="কমা দিয়ে আলাদা" defaultValue={bookmark?.tags.join(", ")} />}
      </Field>
      <FormButtons
        saving={saving}
        remove={
          bookmark && {
            ...deleting,
            label: "Bookmark মুছুন",
            question: "এই bookmark মুছে যাবে। মুছবেন?",
            onConfirm: () => deleting.submit({ id: bookmark.id }),
          }
        }
      />
    </form>
  );
}
