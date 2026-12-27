export const MIN_PASSWORD_LENGTH = 12;

/** Rough guess of strength in bits. Repeats and simple runs (aaaa, 1234, abcd) add almost nothing. */
export function estimateBits(password: string): number {
  const chars = Array.from(password.normalize("NFKC"));
  if (chars.length === 0) return 0;

  let pool = 0;
  if (chars.some((c) => /[a-z]/.test(c))) pool += 26;
  if (chars.some((c) => /[A-Z]/.test(c))) pool += 26;
  if (chars.some((c) => /[0-9]/.test(c))) pool += 10;
  if (chars.some((c) => /[ -/:-@[-`{-~]/.test(c))) pool += 33;
  if (chars.some((c) => c.codePointAt(0)! > 126)) pool += 50;

  let useful = 1;
  for (let i = 1; i < chars.length; i++) {
    const step = Math.abs(chars[i].codePointAt(0)! - chars[i - 1].codePointAt(0)!);
    useful += step <= 1 ? 0.2 : 1;
  }
  // A short block typed again and again is only as strong as the block.
  const text = chars.join("");
  const block = text.match(/^(.+?)\1+$/)?.[1];
  if (block) useful = Math.min(useful, Array.from(block).length);

  return Math.round(useful * Math.log2(pool));
}

export type Strength = "short" | "weak" | "fair" | "strong";

export function passwordStrength(password: string): Strength {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) return "short";
  const bits = estimateBits(password);
  return bits < 50 ? "weak" : bits < 75 ? "fair" : "strong";
}

export const isAcceptablePassword = (password: string) =>
  ["fair", "strong"].includes(passwordStrength(password));
