"use client";

import { useEffect, useState } from "react";
import { type DocumentMeta, openDocumentMeta } from "@/lib/crypto/records";
import { useVault } from "@/features/vault/vault-provider";
import type { DocumentRow, NamedDocument } from "./types";

/** Names of normal documents always, and of locked ones only while the vault is open. */
export function useNames(rows: DocumentRow[]): NamedDocument[] {
  const { key } = useVault();
  const [opened, setOpened] = useState<{ key: CryptoKey; names: Map<string, DocumentMeta> }>();

  useEffect(() => {
    if (!key) return;
    let current = true;
    const locked = rows.filter((row) => row.mode === "locked");
    void Promise.all(
      locked.map(async (row) => {
        const sealed = { ciphertext: row.meta_ciphertext!, iv: row.meta_iv! };
        const meta = await openDocumentMeta(key, row.id, row.version, sealed).catch(() => null);
        return [row.id, meta] as const;
      }),
    ).then((pairs) => {
      if (!current) return;
      setOpened({ key, names: new Map(pairs.filter((pair): pair is [string, DocumentMeta] => pair[1] !== null)) });
    });
    return () => {
      current = false;
      setOpened(undefined); // when the vault locks, the names go too
    };
  }, [key, rows]);

  return rows.map((row) => ({
    row,
    meta:
      row.mode === "normal"
        ? { title: row.title!, mimeType: row.mime_type!, tags: row.tags }
        : ((key && opened?.key === key && opened.names.get(row.id)) || null),
  }));
}
