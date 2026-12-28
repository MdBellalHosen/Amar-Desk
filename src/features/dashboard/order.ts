export const CARD_KEYS = ["money", "attendance", "tasks", "habits", "upcoming"] as const;
export type CardKey = (typeof CARD_KEYS)[number];

/** The saved order, without names that no longer exist and with new cards added at the end. */
export function cardOrder(saved: readonly string[]): CardKey[] {
  const known = [...new Set(saved)].filter((key): key is CardKey => CARD_KEYS.includes(key as CardKey));
  return [...known, ...CARD_KEYS.filter((key) => !known.includes(key))];
}

export function moveCard(order: CardKey[], key: CardKey, step: -1 | 1): CardKey[] {
  const from = order.indexOf(key);
  const to = from + step;
  if (to < 0 || to >= order.length) return order;
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
