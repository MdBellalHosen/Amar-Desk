"use client";

import { ChevronRight, CircleAlert, Copy, ExternalLink, Eye, EyeOff, KeyRound, Lock, Plus, ScanFace } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { openItem } from "@/lib/crypto/records";
import { friendlyDate, todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { passwordStrength } from "@/lib/password-rules";
import { matches, searchable } from "@/lib/tags";
import { copySecret } from "./copy-secret";
import { ItemForm, type OpenItem } from "./item-form";
import { PasskeySettings } from "./passkey-settings";
import { VAULT_CATEGORIES, type VaultKeys, type VaultRow } from "./types";
import { ChangeMasterForm, UnlockForm } from "./unlock-form";
import { useVault } from "./vault-provider";

export function VaultView({ keys, rows }: { keys: VaultKeys; rows: VaultRow[] }) {
  const { key } = useVault();
  if (!key) {
    return (
      <div className="mx-auto max-w-md px-4 md:px-0">
        <div className="mb-5 grid size-14 place-items-center rounded-full bg-secondary">
          <Lock aria-hidden className="size-6 text-primary" />
        </div>
        <UnlockForm keys={keys} />
      </div>
    );
  }
  // Leaves the screen when the vault locks, and every decrypted item goes with it.
  return <VaultContents vaultKey={key} keys={keys} rows={rows} />;
}

type Entry = OpenItem | { id: string; version: number; item: null };
type Panel = { kind: "new" } | { kind: "master" } | { kind: "passkey" } | { kind: "view" | "edit"; id: string };

function VaultContents({ vaultKey, keys, rows }: { vaultKey: CryptoKey; keys: VaultKeys; rows: VaultRow[] }) {
  const vault = useVault();
  const [entries, setEntries] = useState<Entry[]>();
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel>();
  const close = () => setPanel(undefined);

  useEffect(() => {
    let current = true;
    void Promise.all(
      rows.map(async ({ id, version, ...sealed }): Promise<Entry> => {
        const item = await openItem(vaultKey, id, version, sealed).catch(() => null);
        return { id, version, item };
      }),
    ).then((opened) => current && setEntries(opened));
    return () => {
      current = false;
    };
  }, [rows, vaultKey]);

  const items = useMemo(
    () =>
      (entries ?? [])
        .filter((entry): entry is OpenItem => entry.item !== null)
        .sort((a, b) => a.item.site.localeCompare(b.item.site, "bn")),
    [entries],
  );
  const damaged = (entries?.length ?? 0) - items.length;

  const uses = new Map<string, number>();
  for (const { item } of items) {
    if (item.password) uses.set(item.password, (uses.get(item.password) ?? 0) + 1);
  }
  const isReused = ({ item }: OpenItem) => (uses.get(item.password) ?? 0) > 1;
  const reused = items.filter(isReused).length;

  const shown = items.filter(({ item }) => {
    const category = VAULT_CATEGORIES[item.category as keyof typeof VAULT_CATEGORIES];
    return matches(searchable(item.site, item.username, item.url, category, ...item.tags), query);
  });
  const opened = panel && "id" in panel ? items.find(({ id }) => id === panel.id) : undefined;

  return (
    <>
      <div className="mb-4 flex gap-2 px-4 md:px-0">
        <Input
          type="search"
          aria-label="Vault-এ খুঁজুন"
          placeholder="Site, username বা tag"
          autoComplete="off"
          autoCapitalize="none"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button variant="outline" onClick={vault.lock}>
          <Lock aria-hidden /> Lock
        </Button>
      </div>

      {reused > 0 && (
        <Warning>{toBanglaDigits(reused)}টা account-এ একই password আছে। একটা ফাঁস হলে বাকিগুলোও ঝুঁকিতে পড়ে।</Warning>
      )}
      {damaged > 0 && (
        <Warning>
          {toBanglaDigits(damaged)}টা item খোলা গেল না। Database-এ কেউ বদলেছে বা নষ্ট হয়েছে। Backup থেকে ফেরান।
        </Warning>
      )}

      {entries && (
        <ul className="khata">
          {shown.map((entry) => (
            <li key={entry.id}>
              <span aria-hidden className="text-lg font-semibold text-primary">
                {Array.from(entry.item.site)[0]?.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setPanel({ kind: "view", id: entry.id })}
                className="flex items-center gap-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{entry.item.site}</span>
                  <span className="block truncate text-sm text-muted-foreground">{entry.item.username}</span>
                </span>
                {isReused(entry) && <span className="shrink-0 text-sm text-destructive">একই password</span>}
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
          <li>
            <Plus aria-hidden className="size-5 text-primary" />
            <button type="button" onClick={() => setPanel({ kind: "new" })} className="text-left font-medium text-primary">
              {items.length === 0 ? "প্রথম password রাখুন" : "নতুন password রাখুন"}
            </button>
          </li>
        </ul>
      )}
      {items.length > 0 && shown.length === 0 && (
        <p className="mt-4 px-4 text-muted-foreground md:px-0">এই নামে কিছু নেই।</p>
      )}

      <div className="mt-6 -ml-4 flex flex-col items-start px-4 md:px-0">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setPanel({ kind: "master" })}>
          <KeyRound aria-hidden /> Master password বদলান
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setPanel({ kind: "passkey" })}>
          <ScanFace aria-hidden /> Face ID দিয়ে খোলা
        </Button>
      </div>

      <Sheet open={Boolean(panel && (opened || !("id" in panel)))} onOpenChange={(open) => !open && close()}>
        {panel?.kind === "new" && (
          <SheetContent title="নতুন password">
            <ItemForm vaultKey={vaultKey} onDone={close} />
          </SheetContent>
        )}
        {panel?.kind === "master" && (
          <SheetContent title="Master password বদলান">
            <ChangeMasterForm keys={keys} onDone={close} />
          </SheetContent>
        )}
        {panel?.kind === "passkey" && (
          <SheetContent title="Face ID দিয়ে vault খোলা">
            <PasskeySettings keys={keys} onDone={close} />
          </SheetContent>
        )}
        {panel?.kind === "view" && opened && (
          <SheetContent title={opened.item.site}>
            <ItemDetails
              entry={opened}
              reused={isReused(opened)}
              onEdit={() => setPanel({ kind: "edit", id: opened.id })}
            />
          </SheetContent>
        )}
        {panel?.kind === "edit" && opened && (
          <SheetContent title={`${opened.item.site} বদলান`}>
            <ItemForm vaultKey={vaultKey} existing={opened} onDone={close} />
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="mx-4 mb-4 flex gap-2.5 rounded-md border border-destructive/50 bg-card p-3 md:mx-0">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
      <span>{children}</span>
    </p>
  );
}

/** Only web addresses become links. "javascript:" and the like stay plain text. */
function webAddress(text: string): string | null {
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function ItemDetails({ entry, reused, onEdit }: { entry: OpenItem; reused: boolean; onEdit: () => void }) {
  const { item } = entry;
  const [visible, setVisible] = useState(false);
  const link = webAddress(item.url);
  const strength = passwordStrength(item.password);

  return (
    <div className="mt-4">
      <dl className="divide-y border-y">
        {item.username && (
          <Detail label="Username" value={item.username}>
            <CopyIcon label="Username" onClick={() => copySecret(item.username, "Username", false)} />
          </Detail>
        )}
        {item.password && (
          <Detail label="Password" value={visible ? item.password : "••••••••••"} mono={visible}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={visible ? "Password লুকান" : "Password দেখুন"}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </Button>
            <CopyIcon label="Password" onClick={() => copySecret(item.password, "Password", true)} />
          </Detail>
        )}
        {item.url && (
          <Detail label="ঠিকানা" value={item.url}>
            {link && (
              <Button asChild variant="ghost" size="icon">
                <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Site খুলুন">
                  <ExternalLink aria-hidden />
                </a>
              </Button>
            )}
          </Detail>
        )}
        {item.note && <Detail label="Note" value={item.note} />}
        {item.tags.length > 0 && <Detail label="Tag" value={item.tags.join(", ")} />}
      </dl>
      <p className="mt-3 text-sm text-muted-foreground">
        {VAULT_CATEGORIES[item.category as keyof typeof VAULT_CATEGORIES] ?? "অন্যান্য"}।
        {item.password && item.passwordChangedOn && ` Password বদলেছে ${friendlyDate(item.passwordChangedOn, todayInDhaka())}।`}
      </p>
      {item.password && (reused || strength === "short" || strength === "weak") && (
        <p className="mt-2 text-destructive">
          {reused ? "এই password আরেক জায়গায়ও আছে। বদলে নিন।" : "এই password দুর্বল। বদলে নিন।"}
        </p>
      )}
      <Button variant="outline" className="mt-5 w-full" onClick={onEdit}>
        বদলান
      </Button>
    </div>
  );
}

function Detail({ label, value, mono, children }: { label: string; value: string; mono?: boolean; children?: ReactNode }) {
  return (
    <div className="flex min-h-15 items-center gap-1 py-2">
      <div className="min-w-0 flex-1">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className={mono ? "font-mono break-all" : "break-words whitespace-pre-wrap"}>{value}</dd>
      </div>
      {children}
    </div>
  );
}

function CopyIcon({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={`${label} copy করুন`} onClick={onClick}>
      <Copy aria-hidden />
    </Button>
  );
}
