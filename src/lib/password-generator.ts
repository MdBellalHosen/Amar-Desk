// Letters and digits that look alike (l, I, 1, O, 0) are left out, for typing on another device.
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%&*-_=+?.";

export const MIN_GENERATED = 12;
export const MAX_GENERATED = 40;

/** Every value below `limit` is equally likely: values that would favour some are thrown away. */
function randomBelow(limit: number): number {
  const top = Math.floor(2 ** 32 / limit) * limit;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= top);
  return buffer[0] % limit;
}
const pick = (text: string) => text[randomBelow(text.length)];

/** At least one of each kind, in random places. */
export function generatePassword(length: number, symbols: boolean): string {
  const size = Math.min(MAX_GENERATED, Math.max(MIN_GENERATED, Math.round(length)));
  const kinds = [LOWER, UPPER, DIGITS, ...(symbols ? [SYMBOLS] : [])];
  const all = kinds.join("");
  const chars = [...kinds.map(pick), ...Array.from({ length: size - kinds.length }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
