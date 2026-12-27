"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useSubmit } from "@/components/use-submit";
import { toBanglaDigits } from "@/lib/digits";
import { formatSize } from "@/lib/files";
import { deleteForever, trashDocument } from "./actions";
import { CATEGORIES, type DocumentRow } from "./types";
import { useNames } from "./use-names";

const DAY = 86_400_000;

export function TrashList({ rows, now }: { rows: DocumentRow[]; now: number }) {
  const [openedId, setOpenedId] = useState<string>();
  const documents = useNames(rows);
  const opened = documents.find(({ row }) => row.id === openedId);
  const close = () => setOpenedId(undefined);
  const restoring = useSubmit(trashDocument, () => {
    toast("Document ফিরে এসেছে");
    close();
  });
  const deleting = useSubmit(deleteForever, () => {
    toast("স্থায়ীভাবে মোছা হয়েছে");
    close();
  });
  const busy = restoring.pending || deleting.pending;

  return (
    <>
      <ul className="khata">
        {documents.map(({ row, meta }) => {
          const left = Math.max(0, 30 - Math.floor((now - Date.parse(row.deleted_at!)) / DAY));
          return (
            <li key={row.id}>
              <Trash2 aria-hidden className="size-5 text-muted-foreground" />
              <button type="button" onClick={() => setOpenedId(row.id)} className="text-left">
                <span className="block truncate">{meta?.title ?? "Locked document"}</span>
                <span className="block text-sm text-muted-foreground">
                  {CATEGORIES[row.category]}, {formatSize(row.size)}, আর {toBanglaDigits(left)} দিন থাকবে
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(opened)} onOpenChange={(open) => !open && close()}>
        {opened && (
          <SheetContent title={opened.meta?.title ?? "Locked document"}>
            <div className="mt-4 space-y-3">
              <FormError>{restoring.error ?? deleting.error}</FormError>
              <Button
                className="w-full"
                disabled={busy}
                onClick={() => restoring.submit({ id: opened.row.id, trashed: false })}
              >
                ফিরিয়ে আনুন
              </Button>
              <ConfirmButton
                label="এখনই স্থায়ীভাবে মুছুন"
                question="File আর ফেরানো যাবে না। মুছবেন?"
                disabled={busy}
                onConfirm={() => deleting.submit({ id: opened.row.id })}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
