import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { addMonths, monthName } from "@/lib/dates";

export function MonthNav({ path, month }: { path: string; month: string }) {
  const link = (count: number) => `${path}?month=${addMonths(month, count)}`;
  return (
    <div className="flex items-center justify-between">
      <Button asChild variant="ghost" size="icon">
        <Link href={link(-1)} aria-label="আগের মাস" scroll={false}>
          <ChevronLeft aria-hidden />
        </Link>
      </Button>
      <h2 className="text-xl font-semibold">{monthName(month)}</h2>
      <Button asChild variant="ghost" size="icon">
        <Link href={link(1)} aria-label="পরের মাস" scroll={false}>
          <ChevronRight aria-hidden />
        </Link>
      </Button>
    </div>
  );
}
