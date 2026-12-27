import { CircleAlert } from "lucide-react";

/** Always in the page, so screen readers announce a message that appears later. */
export function FormError({ id, children }: { id?: string; children?: string }) {
  return (
    <div id={id} role="alert">
      {children && (
        <p className="flex gap-2 text-destructive">
          <CircleAlert aria-hidden className="mt-1 size-4.5 shrink-0" />
          <span>{children}</span>
        </p>
      )}
    </div>
  );
}
