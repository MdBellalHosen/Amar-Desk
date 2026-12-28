"use client";

import {
  Bookmark,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  FileText,
  GraduationCap,
  HandCoins,
  KeyRound,
  ListChecks,
  Lock,
  type LucideIcon,
  NotebookPen,
  ReceiptText,
  Repeat,
  SquareKanban,
  StickyNote,
  Target,
  UserRound,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { type Direction, LOAN_SIDE } from "@/features/loans/types";
import { isIncoming, type TransactionType, TYPE_NAMES } from "@/features/money/types";
import type { VaultKeys } from "@/features/vault/types";
import { UnlockForm } from "@/features/vault/unlock-form";
import { useVault } from "@/features/vault/vault-provider";
import { openDocumentMeta, openItem, openJournal } from "@/lib/crypto/records";
import { friendlyDate, monthOf } from "@/lib/dates";
import { plainPreview } from "@/lib/markdown";
import { formatTaka } from "@/lib/money";
import { matches, searchable } from "@/lib/tags";
import { getLockedRows, searchEverything, type SearchHit } from "./actions";

type Result = { key: string; icon: LucideIcon; title: string; detail: string; href: string; /** Opens in a new tab. */ outside?: boolean };
type Group = { name: string; results: Result[] };

const KINDS: Record<SearchHit["kind"], { name: string; icon: LucideIcon }> = {
  transaction: { name: "টাকা", icon: Wallet },
  task: { name: "Tasks", icon: ListChecks },
  bill: { name: "Bills", icon: ReceiptText },
  loan: { name: "দেনা-পাওনা", icon: HandCoins },
  project: { name: "Projects", icon: SquareKanban },
  expiry: { name: "মেয়াদ", icon: CalendarClock },
  goal: { name: "Goals", icon: Target },
  habit: { name: "Habits", icon: Repeat },
  contact: { name: "Contacts", icon: UserRound },
  bookmark: { name: "Bookmarks", icon: Bookmark },
  course: { name: "Learning", icon: GraduationCap },
  note: { name: "Notes", icon: StickyNote },
  document: { name: "Documents", icon: FileText },
  place: { name: "Attendance", icon: CalendarCheck },
};
function toResult(hit: SearchHit, today: string): Result {
  const base = { key: `${hit.kind}/${hit.id}`, icon: KINDS[hit.kind].icon };
  const date = hit.happened_on ? friendlyDate(hit.happened_on, today) : "";
  switch (hit.kind) {
    case "transaction": {
      const [text, type, amount] = (hit.detail ?? "").split(/\|(?=[a-z_]+\|\d+$)|\|(?=\d+$)/);
      return {
        ...base,
        title: `${TYPE_NAMES[hit.title as TransactionType] ?? hit.title} ${isIncoming(type as TransactionType) ? "+" : ""}${formatTaka(Number(amount))}`,
        detail: [date, text].filter(Boolean).join(", "),
        href: `/money?month=${monthOf(hit.happened_on!)}`,
      };
    }
    case "task": {
      const done = hit.detail === "done";
      const later = hit.happened_on === null || hit.happened_on > today;
      return {
        ...base,
        title: hit.title,
        detail: done ? "শেষ" : date || "তারিখ ছাড়া",
        href: done ? "/tasks?view=done" : later ? "/tasks?view=upcoming" : "/tasks",
      };
    }
    case "note":
      return { ...base, title: hit.title || "নাম ছাড়া note", detail: plainPreview(hit.detail ?? ""), href: `/notes/${hit.id}` };
    case "document":
      return { ...base, title: hit.title, detail: hit.detail ?? "", href: `/documents/${hit.id}` };
    case "bill":
      return { ...base, title: hit.title, detail: `${formatTaka(Number(hit.detail))}, পরেরটা ${date}`, href: "/bills" };
    case "loan": {
      const [direction, left] = (hit.detail ?? "").split("|");
      const state = Number(left) === 0 ? "শোধ হয়েছে" : `${LOAN_SIDE[direction as Direction]} ${formatTaka(Number(left))}`;
      return { ...base, title: hit.title, detail: state, href: "/loans" };
    }
    case "project":
      return { ...base, title: hit.title, detail: hit.detail ?? "", href: `/projects/${hit.id}` };
    case "expiry":
      return { ...base, title: hit.title, detail: `মেয়াদ ${date}`, href: "/expiry" };
    case "goal":
      return { ...base, title: hit.title, detail: date ? `শেষ তারিখ ${date}` : "", href: "/goals" };
    case "habit":
      return { ...base, title: hit.title, detail: "", href: "/habits" };
    case "contact":
      return { ...base, title: hit.title, detail: hit.detail ?? "", href: "/contacts" };
    case "bookmark":
      return { ...base, title: hit.title, detail: hit.detail ?? "", href: hit.detail!, outside: true };
    case "course":
      return { ...base, title: hit.title, detail: hit.detail ?? "", href: "/learning" };
    case "place":
      return { ...base, title: hit.title, detail: "", href: `/attendance/${hit.id}` };
  }
}

type LockedEntry = { text: string; result: Result };

/** Vault items, locked documents and the journal, opened in memory while the vault is open, and dropped with it. */
function useLockedEntries(today: string): LockedEntry[] | undefined {
  const { key } = useVault();
  const [opened, setOpened] = useState<{ key: CryptoKey; entries: LockedEntry[] }>();
  useEffect(() => {
    if (!key) return;
    let current = true;
    void (async () => {
      const { items, documents, journal } = await getLockedRows();
      const entries = await Promise.all([
        ...items.map(async ({ id, version, ...sealed }) => {
          const item = await openItem(key, id, version, sealed);
          return {
            text: searchable(item.site, item.username, item.url, ...item.tags),
            result: { key: id, icon: KeyRound, title: item.site, detail: item.username, href: "/vault" },
          };
        }).map((entry) => entry.catch(() => null)),
        ...documents.map(async (row) => {
          const meta = await openDocumentMeta(key, row.id, row.version, { ciphertext: row.meta_ciphertext!, iv: row.meta_iv! });
          return {
            text: searchable(meta.title, row.folder, ...meta.tags),
            result: { key: row.id, icon: Lock, title: meta.title, detail: "Locked document", href: `/documents/${row.id}` },
          };
        }).map((entry) => entry.catch(() => null)),
        ...journal.map(async (row) => {
          const text = await openJournal(key, row.id, row.version, row.entry_date, row);
          const result = { key: row.id, icon: NotebookPen, title: friendlyDate(row.entry_date, today), detail: text.slice(0, 200), href: `/journal/${row.entry_date}` };
          return { text: searchable(text), result };
        }).map((entry) => entry.catch(() => null)),
      ]);
      if (current) setOpened({ key, entries: entries.filter((entry) => entry !== null) });
    })().catch(() => {});
    return () => {
      current = false;
      setOpened(undefined);
    };
  }, [key, today]);
  return key && opened?.key === key ? opened.entries : undefined;
}

export function SearchView({ keys, today }: { keys: VaultKeys; today: string }) {
  const vault = useVault();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; hits: SearchHit[]; failed?: boolean }>({ query: "", hits: [] });
  const [unlocking, setUnlocking] = useState(false);
  const locked = useLockedEntries(today);
  const text = query.trim();

  useEffect(() => {
    if (!text) return;
    let current = true;
    const timer = setTimeout(async () => {
      const hits = await searchEverything(text).catch(() => null);
      if (current) setFound({ query: text, hits: hits ?? [], failed: hits === null });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const groups: Group[] = text
    ? [
        { name: "Vault", results: (locked ?? []).filter((entry) => matches(entry.text, text)).map((entry) => entry.result) },
        ...Object.entries(KINDS).map(([kind, { name }]) => ({
          name,
          results: found.hits.filter((hit) => hit.kind === kind).map((hit) => toResult(hit, today)),
        })),
      ].filter((group) => group.results.length > 0)
    : [];
  const settled = found.query === text;

  return (
    <>
      <div className="mb-6 px-4 md:px-0">
        <Input
          type="search"
          aria-label="সব জায়গায় খুঁজুন"
          placeholder="খরচ, task, note, document"
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {!vault.key && (
          <Button variant="ghost" size="sm" className="mt-1 -ml-3 text-primary" onClick={() => setUnlocking(true)}>
            <Lock aria-hidden /> Vault-এও খুঁজুন
          </Button>
        )}
      </div>

      <div aria-live="polite">
        {text && settled && groups.length === 0 && (
          <p className="px-4 text-muted-foreground md:px-0">
            {found.failed ? "খোঁজা গেল না। Internet দেখে আবার চেষ্টা করুন।" : `“${text}” কোথাও নেই।`}
          </p>
        )}
      </div>
      <div className={text && !settled ? "opacity-60 transition-opacity" : undefined}>
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name} className="mb-6">
            <h2 className="mb-1.5 px-4 font-medium text-muted-foreground md:px-0">{group.name}</h2>
            <ul className="khata">
              {group.results.map(({ key, icon: Icon, title, detail, href, outside }) => (
                <li key={key}>
                  <Icon aria-hidden className="size-5 text-primary" />
                  <Link href={href} {...(outside ? { target: "_blank", rel: "noreferrer" } : {})} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{title}</span>
                      {detail && <span className="block truncate text-sm text-muted-foreground">{detail}</span>}
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <Sheet open={unlocking && !vault.key} onOpenChange={setUnlocking}>
        <SheetContent title="Vault খুলুন">
          <div className="mt-4">
            <UnlockForm keys={keys} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
