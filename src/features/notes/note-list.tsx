"use client";

import { Pin, StickyNote } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { friendlyDate, todayInDhaka } from "@/lib/dates";
import { plainPreview } from "@/lib/markdown";
import { matches, searchable } from "@/lib/tags";
import type { Note } from "./types";

export function NoteList({ notes, today }: { notes: Note[]; today: string }) {
  const [query, setQuery] = useState("");
  const shown = notes.filter((note) => matches(searchable(note.title, note.body, ...note.tags), query));
  return (
    <>
      <div className="mb-4 px-4 md:px-0">
        <Input
          type="search"
          aria-label="Note খুঁজুন"
          placeholder="লেখা বা tag"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.length === 0 && <p className="px-4 text-muted-foreground md:px-0">মেলেনি।</p>}
      <ul className="khata">
        {shown.map((note) => {
          const preview = plainPreview(note.body);
          const Icon = note.pinned_at ? Pin : StickyNote;
          return (
            <li key={note.id}>
              <Icon aria-label={note.pinned_at ? "আটকানো" : undefined} aria-hidden={!note.pinned_at} className="size-5 text-primary" />
              <Link href={`/notes/${note.id}`} className="block">
                <span className="block truncate">{note.title || preview || "নাম ছাড়া note"}</span>
                {note.title && preview && <span className="block truncate text-sm text-muted-foreground">{preview}</span>}
                <span className="block truncate text-sm text-muted-foreground">
                  {[friendlyDate(todayInDhaka(new Date(note.updated_at)), today), ...note.tags.map((tag) => `#${tag}`)].join("  ")}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
