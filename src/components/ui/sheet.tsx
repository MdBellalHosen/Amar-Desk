"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

type SheetContentProps = Omit<ComponentProps<typeof Dialog.Content>, "title"> & {
  title: ReactNode;
  description?: ReactNode;
};

/** Slides up from the bottom on a phone. Sits in the middle on a wider screen. */
export function SheetContent({ title, description, className, children, ...props }: SheetContentProps) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <Dialog.Content
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-popover px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-popover-foreground duration-250",
          "data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom",
          "md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-full md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:data-[state=closed]:fade-out-0 md:data-[state=closed]:slide-out-to-bottom-4 md:data-[state=open]:fade-in-0 md:data-[state=open]:slide-in-from-bottom-4",
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <div className="flex items-start justify-between gap-4">
          <Dialog.Title className="pt-1.5 text-xl font-semibold">{title}</Dialog.Title>
          <Dialog.Close asChild>
            <Button variant="ghost" size="icon" aria-label="বন্ধ করুন" className="-mr-2">
              <X aria-hidden />
            </Button>
          </Dialog.Close>
        </div>
        {description && (
          <Dialog.Description className="mt-1 text-muted-foreground">{description}</Dialog.Description>
        )}
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
