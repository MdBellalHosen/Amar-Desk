import { daysLeft } from "@/features/bills/types";
import { friendlyDate } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";

export const EXPIRY_KINDS = {
  id: "Passport বা ID",
  licence: "Licence বা card",
  domain: "Domain বা hosting",
  warranty: "Warranty",
  other: "অন্যান্য",
} as const;
export type ExpiryKind = keyof typeof EXPIRY_KINDS;

export type Expiry = { id: string; title: string; kind: ExpiryKind; expires_on: string; note: string | null };

/** "আজ শেষ দিন", "১২ দিন বাকি", "শেষ হয়ে গেছে". For the list and for the notification. */
export function expiryText(date: string, today: string): string {
  const days = daysLeft(date, today);
  if (days < 0) return `শেষ হয়ে গেছে ${friendlyDate(date, today)}`;
  if (days === 0) return "আজ শেষ দিন";
  if (days === 1) return "কাল শেষ দিন";
  return days <= 90 ? `${toBanglaDigits(days)} দিন বাকি` : friendlyDate(date, today);
}
