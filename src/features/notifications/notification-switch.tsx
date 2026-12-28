"use client";

import { useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/components/use-submit";
import { sendTest } from "./actions";
import { canNotify, currentSubscription, turnOff, turnOn } from "./browser";

type State = "checking" | "install" | "impossible" | "denied" | "off" | "on";

async function look(): Promise<{ state: State; endpoint?: string }> {
  if (!canNotify()) return { state: /iPhone|iPad/.test(navigator.userAgent) ? "install" : "impossible" };
  if (Notification.permission === "denied") return { state: "denied" };
  const subscription = await currentSubscription();
  return subscription ? { state: "on", endpoint: subscription.endpoint } : { state: "off" };
}

const WHY: Partial<Record<State, string>> = {
  install: "iPhone-এ আগে app-টা Home Screen-এ রাখতে হয়: Safari-তে Share → Add to Home Screen। তারপর সেই icon থেকে খুলে এখানে আসুন।",
  impossible: "এই browser notification দেখাতে পারে না।",
  denied: "Notification বন্ধ করা আছে। iPhone Settings → Notifications → Amar Desk থেকে চালু করুন।",
};

export function NotificationSwitch({ publicKey }: { publicKey: string | null }) {
  const [now, setNow] = useState<{ state: State; endpoint?: string }>({ state: "checking" });
  const refresh = () => void look().then(setNow);
  useEffect(refresh, []);
  const on = useSubmit(turnOn, () => {
    toast("এই device-এ notification চালু হয়েছে");
    refresh();
  });
  const off = useSubmit(turnOff, () => {
    toast("এই device-এ notification বন্ধ হয়েছে");
    refresh();
  });
  const test = useSubmit(sendTest, () => toast("পাঠানো হয়েছে, কয়েক সেকেন্ডে আসবে"));

  if (!publicKey) {
    return <p className="text-muted-foreground">চালু করতে README-র VAPID key-গুলো বসাতে হবে।</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        {WHY[now.state] ?? "সময় দেওয়া task, bill, ধার ও মেয়াদের শেষ তারিখ আর জন্মদিন মনে করিয়ে দেব, আর সকালে দিনের কাজের সংখ্যা।"}
      </p>
      {now.state === "off" && (
        <Button size="sm" disabled={on.pending} onClick={() => on.submit(publicKey)}>
          {on.pending ? "চালু হচ্ছে…" : "Notification চালু করুন"}
        </Button>
      )}
      {now.state === "on" && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={test.pending} onClick={() => test.submit({ endpoint: now.endpoint! })}>
            একটা পাঠিয়ে দেখুন
          </Button>
          <Button size="sm" variant="ghost" disabled={off.pending} onClick={() => off.submit(undefined)}>
            এই device-এ বন্ধ করুন
          </Button>
        </div>
      )}
      <FormError>{on.error ?? off.error ?? test.error}</FormError>
    </div>
  );
}
