import { toLatinDigits } from "@/lib/digits";

/** The check digit that every real card number has. */
function passesLuhn(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) digit = digit > 4 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

const WORDS = "password|passcode|pass ?word|pwd|পাসওয়ার্ড|otp|ওটিপি|pin|পিন|cvv|cvc|secret|recovery key|master key|api key";
// "my otp is 482913", "password: Kite48", "PIN 4821". A bare question about passwords has no value after the word.
const NAMED = new RegExp(`(?:${WORDS})\\s*(?:number|code|no\\.?)?\\s*(?:is|are|holo|hocche|হলো|হচ্ছে|:|=|-)?\\s*["'“]?([^\\s"'”,।?]{3,})`, "iu");
const KEYS = /\b(?:gsk_|sk-|sb_secret_|ghp_|github_pat_|xox[abp]-|AKIA)[\w-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY/;

/**
 * Looks for something that should not go to an AI service (PRD M02). A guess: it asks the Admin
 * to look again, and cannot promise to find everything.
 */
export function findSecret(message: string): string | null {
  const text = toLatinDigits(message.normalize("NFKC"));
  if (KEYS.test(text)) return "API key";
  for (const [found] of text.matchAll(/\d(?:[ -]?\d){12,18}/g)) {
    if (passesLuhn(found.replace(/\D/g, ""))) return "card number";
  }
  const value = NAMED.exec(text)?.[1];
  // A real value has a digit or a symbol, or mixes capitals. "password change" and "pin করা note" do not.
  if (value && (/\d/.test(value) || /[!@#$%^&*_+]/.test(value) || /[a-z][A-Z]/.test(value))) return "password বা code";
  return null;
}
