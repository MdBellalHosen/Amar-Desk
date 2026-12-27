import { passwordStrength } from "@/lib/password-rules";
import { cn } from "@/lib/utils";

const LEVELS = {
  short: { filled: 1, text: "কমপক্ষে ১২ অক্ষর লাগবে" },
  weak: { filled: 1, text: "দুর্বল, সহজে অনুমান করা যায়" },
  fair: { filled: 2, text: "চলবে, আরও লম্বা হলে ভালো" },
  strong: { filled: 3, text: "শক্ত" },
};

export function StrengthMeter({ password }: { password: string }) {
  if (!password) return <p>৪-৫টা এলোমেলো শব্দ পাশাপাশি লিখলে শক্তও হয়, মনেও থাকে।</p>;
  const strength = passwordStrength(password);
  const { filled, text } = LEVELS[strength];
  return (
    <div className="flex items-center gap-3">
      <div aria-hidden className="flex w-24 gap-1">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={cn(
              "h-1.5 flex-1 rounded-full bg-border transition-colors",
              step <= filled && (filled === 1 ? "bg-destructive" : filled === 2 ? "bg-accent" : "bg-primary"),
            )}
          />
        ))}
      </div>
      <p aria-live="polite">{text}</p>
    </div>
  );
}
