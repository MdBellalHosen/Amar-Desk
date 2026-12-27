import { toast } from "@/components/toast";

const CLEAR_AFTER_MS = 30_000;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Copies, and tries to empty the clipboard 30 seconds later. An iPhone can refuse that when the
 * app is in the background, so the message promises only a try (PRD M03).
 */
export async function copySecret(text: string, label: string, secret: boolean) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    toast("Copy হয়নি। দেখে হাতে লিখুন।");
    return;
  }
  clearTimeout(timer);
  if (!secret) return toast(`${label} copy হয়েছে`);
  toast(`${label} copy হয়েছে। ৩০ সেকেন্ড পর মোছার চেষ্টা হবে।`);
  timer = setTimeout(() => {
    navigator.clipboard.writeText("").catch(() => {});
  }, CLEAR_AFTER_MS);
}
