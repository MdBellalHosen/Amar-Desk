/** "work, পড়া,work" gives ["work", "পড়া"]. Both kinds of comma work, and so does #tag. */
export const parseTags = (text: string): string[] =>
  [...new Set(text.split(/[,،\n]/).map((tag) => tag.trim().replace(/^#+/, "").slice(0, 40)))].filter(Boolean).slice(0, 20);

/** Lower case, and the same letters typed on different keyboards become equal. */
export const searchable = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" ").normalize("NFKC").toLowerCase();

/** Every word must be somewhere in the text. */
export const matches = (text: string, query: string) =>
  searchable(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
