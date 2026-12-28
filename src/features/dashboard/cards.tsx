"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Fragment, type ReactNode, startTransition, useOptimistic, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveSettings } from "@/features/settings/actions";
import { type CardKey, moveCard } from "./order";

const NAMES: Record<CardKey, string> = {
  money: "Balance",
  attendance: "আজকের attendance",
  tasks: "আজকের কাজ",
  habits: "আজকের habit",
  upcoming: "আগামী ৭ দিন",
};

export function DashboardCards({ order: saved, cards }: { order: CardKey[]; cards: Record<CardKey, ReactNode> }) {
  const [order, setOrder] = useOptimistic(saved);
  const [sorting, setSorting] = useState(false);

  function move(key: CardKey, step: -1 | 1) {
    const next = moveCard(order, key, step);
    startTransition(async () => {
      setOrder(next);
      await saveSettings({ dashboard_order: next });
    });
  }

  if (sorting) {
    return (
      <section aria-label="Card সাজান">
        <ul className="mb-5 divide-y border-y bg-card">
          {order.map((key, index) => (
            <li key={key} className="flex min-h-14 items-center gap-1 px-4">
              <span className="flex-1">{NAMES[key]}</span>
              <Button
                variant="ghost"
                size="icon"
                disabled={index === 0}
                aria-label={`${NAMES[key]} উপরে নিন`}
                onClick={() => move(key, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={index === order.length - 1}
                aria-label={`${NAMES[key]} নিচে নিন`}
                onClick={() => move(key, 1)}
              >
                <ArrowDown aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div className="px-4 md:px-0">
          <Button onClick={() => setSorting(false)}>হয়ে গেছে</Button>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="space-y-9">
        {order.map((key) => cards[key] && <Fragment key={key}>{cards[key]}</Fragment>)}
      </div>
      <div className="mt-9 px-4 md:px-0">
        <Button variant="ghost" size="sm" className="-ml-4 text-muted-foreground" onClick={() => setSorting(true)}>
          Card-এর ক্রম বদলান
        </Button>
      </div>
    </>
  );
}
