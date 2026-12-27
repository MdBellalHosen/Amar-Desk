"use client";

import { WandSparkles } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Field } from "@/components/field";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSubmit } from "@/components/use-submit";
import { sealItem, type VaultItem } from "@/lib/crypto/records";
import { todayInDhaka } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { generatePassword, MAX_GENERATED, MIN_GENERATED } from "@/lib/password-generator";
import { parseTags } from "@/lib/tags";
import { deleteVaultItem, saveVaultItem } from "./actions";
import { VAULT_CATEGORIES } from "./types";

export type OpenItem = { id: string; version: number; item: VaultItem };

type ItemFormProps = { vaultKey: CryptoKey; existing?: OpenItem; onDone: () => void };

const EMPTY: VaultItem = {
  site: "",
  username: "",
  password: "",
  url: "",
  note: "",
  category: "other",
  tags: [],
  passwordChangedOn: "",
};

/** None of these inputs has a name, so nothing here can be sent as a normal form. */
export function ItemForm({ vaultKey, existing, onDone }: ItemFormProps) {
  const [item, setItem] = useState<VaultItem>(existing?.item ?? EMPTY);
  const [tags, setTags] = useState(existing?.item.tags.join(", ") ?? "");
  const [length, setLength] = useState(20);
  const [symbols, setSymbols] = useState(true);
  const [generating, setGenerating] = useState(false);
  const set = (change: Partial<VaultItem>) => setItem((old) => ({ ...old, ...change }));

  const saving = useSubmit(
    async (next: VaultItem) => {
      const id = existing?.id ?? crypto.randomUUID();
      const version = (existing?.version ?? 0) + 1;
      return saveVaultItem({ id, version, ...(await sealItem(vaultKey, id, version, next)) });
    },
    () => {
      toast(existing ? "বদল save হয়েছে" : "Vault-এ রাখা হয়েছে");
      onDone();
    },
  );
  const deleting = useSubmit(deleteVaultItem, () => {
    toast("মোছা হয়েছে");
    onDone();
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!item.site.trim()) return saving.setError("Site বা app-এর নাম দিন।");
    const changed = item.password !== existing?.item.password;
    saving.submit({
      ...item,
      site: item.site.trim(),
      username: item.username.trim(),
      url: item.url.trim(),
      tags: parseTags(tags),
      passwordChangedOn: changed ? todayInDhaka() : item.passwordChangedOn,
    });
  }

  function generate(nextLength = length, nextSymbols = symbols) {
    setGenerating(true);
    set({ password: generatePassword(nextLength, nextSymbols) });
  }

  const busy = saving.pending || deleting.pending;
  return (
    <form method="post" onSubmit={submit} className="mt-4 space-y-4">
      <Field label="Site বা app">
        {(id) => (
          <Input
            id={id}
            autoFocus={!existing}
            autoComplete="off"
            maxLength={100}
            placeholder="যেমন GitHub"
            value={item.site}
            onChange={(event) => set({ site: event.target.value })}
          />
        )}
      </Field>
      <Field label="Username বা email">
        {(id) => (
          <Input
            id={id}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            data-1p-ignore
            maxLength={200}
            value={item.username}
            onChange={(event) => set({ username: event.target.value })}
          />
        )}
      </Field>
      <div>
        <PasswordField
          label="Password"
          autoComplete="off"
          data-1p-ignore
          maxLength={500}
          value={item.password}
          onChange={(event) => set({ password: event.target.value })}
        />
        <Button variant="ghost" size="sm" className="mt-1 -ml-3 text-primary" onClick={() => generate()}>
          <WandSparkles aria-hidden /> নতুন password বানান
        </Button>
        {generating && (
          <div className="rounded-md border bg-background p-3">
            <p className="font-medium break-all" data-testid="generated">
              {item.password}
            </p>
            <Field label={`দৈর্ঘ্য ${toBanglaDigits(length)}`} className="mt-2">
              {(id) => (
                <input
                  id={id}
                  type="range"
                  min={MIN_GENERATED}
                  max={MAX_GENERATED}
                  value={length}
                  onChange={(event) => {
                    setLength(Number(event.target.value));
                    generate(Number(event.target.value));
                  }}
                  className="h-11 w-full accent-primary"
                />
              )}
            </Field>
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={symbols}
                onChange={(event) => {
                  setSymbols(event.target.checked);
                  generate(length, event.target.checked);
                }}
                className="size-6 shrink-0 accent-primary"
              />
              চিহ্ন থাকবে, যেমন ! @ #
            </label>
          </div>
        )}
      </div>
      <Field label="ঠিকানা (URL)">
        {(id) => (
          <Input
            id={id}
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={500}
            placeholder="github.com"
            value={item.url}
            onChange={(event) => set({ url: event.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category">
          {(id) => (
            <Select id={id} value={item.category} onChange={(event) => set({ category: event.target.value })}>
              {Object.entries(VAULT_CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Tag">
          {(id) => (
            <Input
              id={id}
              autoComplete="off"
              placeholder="কমা দিয়ে আলাদা"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Note" hint="Bank PIN, card-এর CVV, OTP আর এই app-এর নিজের password এখানে রাখবেন না।">
        {(id) => (
          <Textarea id={id} maxLength={5000} value={item.note} onChange={(event) => set({ note: event.target.value })} />
        )}
      </Field>
      <FormError>{saving.error ?? deleting.error}</FormError>
      <Button type="submit" className="w-full" disabled={busy}>
        {saving.pending ? "Encrypt হচ্ছে…" : "Save করুন"}
      </Button>
      {existing && (
        <ConfirmButton
          label="মুছে ফেলুন"
          question="মুছলে এই password আর ফেরানো যাবে না। মুছবেন?"
          disabled={busy}
          onConfirm={() => deleting.submit({ id: existing.id })}
        />
      )}
    </form>
  );
}
