import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { NoteEditor } from "@/features/notes/note-editor";
import { getNote } from "@/features/notes/queries";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Note" };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (id === "new") return <NoteEditor note={null} />;
  const note = z.uuid().safeParse(id).success ? await getNote(id) : null;
  if (!note) notFound();
  return <NoteEditor note={note} />;
}
