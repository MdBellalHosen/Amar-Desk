"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type ConfirmButtonProps = {
  label: string;
  question: string;
  confirm?: string;
  onConfirm: () => void;
  disabled?: boolean;
};

/** Deleting takes two taps, and the second button is not where the first one was. */
export function ConfirmButton({ label, question, confirm = "হ্যাঁ, মুছুন", onConfirm, disabled }: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button variant="ghost" className="w-full text-destructive" disabled={disabled} onClick={() => setAsking(true)}>
        <Trash2 aria-hidden />
        {label}
      </Button>
    );
  }
  return (
    <div className="rounded-md border border-destructive p-3" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => setAsking(false)}>
          না, থাক
        </Button>
        <Button
          size="sm"
          className="flex-1 bg-destructive text-background hover:bg-destructive/90"
          disabled={disabled}
          onClick={onConfirm}
        >
          {confirm}
        </Button>
      </div>
    </div>
  );
}
