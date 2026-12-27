"use client";

import { ChevronRight, FileSpreadsheet, FileText, Image as ImageIcon, Lock, LockOpen, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Choice } from "@/components/choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { VaultKeys } from "@/features/vault/types";
import { UnlockForm } from "@/features/vault/unlock-form";
import { useVault } from "@/features/vault/vault-provider";
import { addDays, friendlyDate } from "@/lib/dates";
import { FILE_TYPES, formatSize, isMimeType } from "@/lib/files";
import { matches, searchable } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { purgeDocuments } from "./actions";
import { CATEGORIES, type DocumentRow, type NamedDocument } from "./types";
import { UploadForm } from "./upload-form";
import { useNames } from "./use-names";

type DocumentListProps = { rows: DocumentRow[]; keys: VaultKeys; today: string; needsPurge: boolean };

export function DocumentList({ rows, keys, today, needsPurge }: DocumentListProps) {
  const vault = useVault();
  const [panel, setPanel] = useState<"upload" | "unlock">();
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const documents = useNames(rows);
  const close = () => setPanel(undefined);

  useEffect(() => {
    if (needsPurge) void purgeDocuments();
  }, [needsPurge]);

  const folders = [...new Set(rows.flatMap((row) => row.folder ?? []))].sort((a, b) => a.localeCompare(b, "bn"));
  const shown = documents.filter(
    ({ row, meta }) =>
      (!folder || row.folder === folder) &&
      matches(searchable(meta?.title, CATEGORIES[row.category], row.folder, ...(meta?.tags ?? [])), query),
  );
  const hasLocked = rows.some((row) => row.mode === "locked");

  return (
    <>
      <div className="mb-4 space-y-3 px-4 md:px-0">
        <Button className="w-full md:w-auto" onClick={() => setPanel("upload")}>
          <Plus aria-hidden /> Document রাখুন
        </Button>
        {rows.length > 0 && (
          <Input
            type="search"
            aria-label="Document খুঁজুন"
            placeholder="নাম, folder বা tag"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        {folders.length > 0 && (
          <Choice
            legend="Folder"
            hideLegend
            name="folder"
            layout="wrap"
            options={[{ value: "", label: "সব" }, ...folders.map((name) => ({ value: name, label: name }))]}
            value={folder}
            onChange={setFolder}
          />
        )}
        {hasLocked && (
          <Button variant="outline" size="sm" onClick={() => (vault.key ? vault.lock() : setPanel("unlock"))}>
            {vault.key ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
            {vault.key ? "Vault lock করুন" : "Locked document-এর নাম দেখুন"}
          </Button>
        )}
      </div>

      {shown.length > 0 ? (
        <ul className="khata">
          {shown.map((document) => (
            <DocumentItem key={document.row.id} document={document} today={today} />
          ))}
        </ul>
      ) : (
        <p className="px-4 text-muted-foreground md:px-0">
          {rows.length === 0
            ? "এখনো কিছু নেই। PDF, ছবি বা সনদ রাখুন, এক জায়গায় থাকবে।"
            : hasLocked && !vault.key
              ? "মেলেনি। Locked document-এর নামে খুঁজতে আগে vault খুলুন।"
              : "মেলেনি।"}
        </p>
      )}

      <Sheet open={Boolean(panel)} onOpenChange={(open) => !open && close()}>
        {panel === "upload" && (
          <SheetContent title="Document রাখুন">
            <UploadForm keys={keys} folders={folders} onDone={close} />
          </SheetContent>
        )}
        {panel === "unlock" && (
          <SheetContent title="Vault খুলুন">
            <div className="mt-4">{vault.key ? <Closed onOpen={close} /> : <UnlockForm keys={keys} />}</div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

/** Shown for a moment once the vault is open: it closes the sheet around it. */
function Closed({ onOpen }: { onOpen: () => void }) {
  useEffect(onOpen, [onOpen]);
  return null;
}

function DocumentItem({ document: { row, meta }, today }: { document: NamedDocument; today: string }) {
  const Icon = !meta
    ? Lock
    : meta.mimeType.startsWith("image/")
      ? ImageIcon
      : meta.mimeType.includes("spreadsheet")
        ? FileSpreadsheet
        : FileText;
  const expired = row.expires_on !== null && row.expires_on < today;
  const soon = row.expires_on !== null && row.expires_on <= addDays(today, 30);
  return (
    <li>
      <Icon aria-hidden className="size-5 text-primary" />
      <Link href={`/documents/${row.id}`} className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate", !meta && "text-muted-foreground")}>{meta?.title ?? "Locked document"}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {[CATEGORIES[row.category], row.folder, meta && isMimeType(meta.mimeType) && FILE_TYPES[meta.mimeType].name, formatSize(row.size)]
              .filter(Boolean)
              .join(", ")}
          </span>
          {row.expires_on && (
            <span className={cn("block text-sm", soon ? "text-destructive" : "text-muted-foreground")}>
              {expired ? "মেয়াদ শেষ হয়েছে" : "মেয়াদ"} {friendlyDate(row.expires_on, today)}
            </span>
          )}
        </span>
        {meta && row.mode === "locked" && <Lock aria-label="Locked" className="size-4 shrink-0 text-muted-foreground" />}
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

export function TrashLink({ count }: { count: number }) {
  return (
    <Link href="/documents/trash" className="inline-flex min-h-11 items-center gap-2 font-medium text-primary">
      <Trash2 aria-hidden className="size-5" /> Trash{count > 0 && ` (${count})`}
    </Link>
  );
}
