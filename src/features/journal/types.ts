/** What the server has of one day. Only the browser, with the vault open, can read the text. */
export type JournalRow = { id: string; entry_date: string; version: number; ciphertext: string; iv: string };

export const LONGEST_ENTRY = 20_000;
