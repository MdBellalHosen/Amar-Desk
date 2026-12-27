import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { MarkSlot } from "@/features/attendance/mark-slot";
import { PlaceButton } from "@/features/attendance/place-form";
import { getPlaces, getTodaySlots } from "@/features/attendance/queries";
import { RateNumber, rateMessage } from "@/features/attendance/rate-line";
import type { Place } from "@/features/attendance/types";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage() {
  await requireAdmin();
  const [places, slots] = await Promise.all([getPlaces(), getTodaySlots()]);
  const active = places.filter((place) => !place.archived_at);
  const archived = places.filter((place) => place.archived_at);

  if (places.length === 0) {
    return (
      <>
        <PageTitle title="Attendance" back="/more">
          Class বা office যোগ করে সাপ্তাহিক routine দিন। তারপর প্রতিদিন এক tap-এ হাজিরা দেওয়া যাবে।
        </PageTitle>
        <div className="px-4 md:px-0">
          <PlaceButton first />
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle title="Attendance" back="/more" />
      <section aria-labelledby="today" className="mb-9 px-4 md:px-0">
        <h2 id="today" className="mb-3 text-xl font-semibold">
          আজ
        </h2>
        {slots.length > 0 ? (
          <div className="space-y-5">
            {slots.map((slot) => (
              <MarkSlot key={`${slot.place_id}-${slot.session_no}`} slot={slot} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">Routine-এ আজ কিছু নেই। অন্য দিনের জন্য নিচে থেকে class খুলুন।</p>
        )}
      </section>
      <section aria-labelledby="places" className="mb-6">
        <h2 id="places" className="mb-2 px-4 text-xl font-semibold md:px-0">
          Class ও জায়গা
        </h2>
        <PlaceRows places={active} />
      </section>
      <div className="px-4 md:px-0">
        <PlaceButton />
      </div>
      {archived.length > 0 && (
        <details className="mt-6 px-4 md:px-0">
          <summary className="min-h-11 content-center text-muted-foreground">Archive করা</summary>
          <div className="-mx-4 md:mx-0">
            <PlaceRows places={archived} />
          </div>
        </details>
      )}
    </>
  );
}

function PlaceRows({ places }: { places: Place[] }) {
  return (
    <ul className="divide-y border-y bg-card">
      {places.map((place) => (
        <li key={place.id}>
          <Link href={`/attendance/${place.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{place.name}</span>
              <span className="block text-sm text-muted-foreground">{rateMessage(place)}</span>
            </span>
            <RateNumber place={place} className="text-xl" />
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
