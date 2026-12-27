import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { NoteList } from "@/features/notes/note-list";
import { getNotes } from "@/features/notes/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Notes" };

export default async function NotesPage() {
  await requireAdmin();
  const notes = await getNotes();
  return (
    <>
      <PageTitle title="Notes" back="/more">
        {notes.length === 0 && "যা মনে রাখতে চান লিখে রাখুন। নিজে থেকেই save হয়।"}
      </PageTitle>
      <div className="mb-4 px-4 md:px-0">
        <Button asChild className="w-full md:w-auto">
          <Link href="/notes/new">
            <Plus aria-hidden /> নতুন note
          </Link>
        </Button>
      </div>
      {notes.length > 0 && <NoteList notes={notes} today={todayInDhaka()} />}
    </>
  );
}
