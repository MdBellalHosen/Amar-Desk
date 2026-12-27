"use client";

import { MessageCircle, Trash2 } from "lucide-react";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { friendlyDate, todayInDhaka } from "@/lib/dates";
import { deleteAllThreads, deleteThread } from "./actions";
import type { Thread } from "./types";

export function ThreadList({ threads, today }: { threads: Thread[]; today: string }) {
  const one = useSubmit(deleteThread, () => toast("Chat মোছা হয়েছে"));
  const all = useSubmit(deleteAllThreads, () => toast("সব chat মোছা হয়েছে"));
  const problem = one.error ?? all.error;
  return (
    <section aria-labelledby="earlier">
      <h2 id="earlier" className="mb-2 px-4 text-xl font-semibold md:px-0">
        আগের chat
      </h2>
      <ul className="khata">
        {threads.map((thread) => (
          <li key={thread.id}>
            <MessageCircle aria-hidden className="size-5 text-primary" />
            <div className="flex items-center gap-1">
              <Link href={`/chat/${thread.id}`} className="min-h-11 min-w-0 flex-1 content-center">
                <span className="block truncate">{thread.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {friendlyDate(todayInDhaka(new Date(thread.updated_at)), today)}
                </span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${thread.title}: মুছুন`}
                disabled={one.pending || all.pending}
                onClick={() => one.submit({ id: thread.id })}
              >
                <Trash2 aria-hidden className="text-muted-foreground" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {problem && <p className="mt-2 px-4 text-destructive md:px-0">{problem}</p>}
      {threads.length > 1 && (
        <div className="mt-3 px-4 md:px-0">
          <ConfirmButton
            label="সব chat মুছুন"
            question="সব chat মুছে যাবে, আর ফেরানো যাবে না। Save করা entry-গুলো থাকবে। মুছবেন?"
            disabled={all.pending}
            onConfirm={() => all.submit(undefined)}
          />
        </div>
      )}
    </section>
  );
}
