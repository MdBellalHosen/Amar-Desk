import { toLatinDigits } from "./digits";

// Money is whole paisa everywhere. Text becomes paisa here, digit by digit, never through a decimal.

const MAX_MINOR = 1_000_000_000_000_00; // one lakh crore taka, far below the safe integer limit

/** "১,২৫০.৫" gives 125050. Null when the text is not an amount. */
export function parseTaka(text: string): number | null {
  const clean = toLatinDigits(text).replace(/[৳,\s]/g, "");
  const match = /^(\d{1,13})?(?:\.(\d{0,2}))?$/.exec(clean);
  if (!match || (match[1] === undefined && !match[2])) return null;
  const minor = Number(match[1] ?? 0) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return minor <= MAX_MINOR ? minor : null;
}

const grouped = new Intl.NumberFormat("en-IN");

/** 12505000 gives "৳1,25,050". Paisa show only when there are any. */
export function formatTaka(minor: number): string {
  const paisa = Math.abs(minor) % 100;
  const taka = (Math.abs(minor) - paisa) / 100;
  const sign = minor < 0 ? "−" : "";
  return `${sign}৳${grouped.format(taka)}${paisa ? `.${String(paisa).padStart(2, "0")}` : ""}`;
}

/** For an amount box: "1250.50", or "1250". */
export function takaInput(minor: number): string {
  const text = (Math.abs(minor) / 100).toFixed(2);
  return (minor < 0 ? "-" : "") + text.replace(/\.00$/, "");
}
