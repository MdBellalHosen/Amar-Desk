import { type Bytes, randomBytes } from "./bytes";

// 256 random bits written as 14 groups of 4 characters, for copying onto paper.
// Crockford base32 has no I, L, O or U, so no letter looks like a digit.
// The last group is a checksum that catches copying mistakes.

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const KEY_BYTES = 32;
const KEY_CHARS = 52;
const CHECK_CHARS = 4;

function encode(bytes: Uint8Array, length: number): string {
  let bits = 0;
  let value = 0;
  let text = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += ALPHABET[(value >>> bits) & 31];
      value &= (1 << bits) - 1;
    }
  }
  if (bits > 0) text += ALPHABET[(value << (5 - bits)) & 31];
  return text.slice(0, length);
}

async function checksum(bytes: Bytes): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return encode(hash.subarray(0, 3), CHECK_CHARS);
}

export const createRecoveryBytes = () => randomBytes(KEY_BYTES);

export async function formatRecoveryKey(bytes: Bytes): Promise<string> {
  const text = encode(bytes, KEY_CHARS) + (await checksum(bytes));
  return text.match(/.{4}/g)!.join("-");
}

/** Upper-cases and fixes look-alikes, the way a person would misread their own handwriting. */
export function normalizeRecoveryText(text: string): string {
  return text
    .toUpperCase()
    .replace(/[\s\-–—_.]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** Returns null when the text is not a complete, correctly copied recovery key. */
export async function parseRecoveryKey(text: string): Promise<Bytes | null> {
  const clean = normalizeRecoveryText(text);
  if (clean.length !== KEY_CHARS + CHECK_CHARS) return null;

  const bytes = new Uint8Array(KEY_BYTES);
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of clean.slice(0, KEY_CHARS)) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) return null;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = value >>> bits;
      value &= (1 << bits) - 1;
    }
  }
  if (value !== 0) return null; // the 4 spare bits are always zero
  return (await checksum(bytes)) === clean.slice(KEY_CHARS) ? bytes : null;
}
