import { getAllRecords, getPlaces } from "@/features/attendance/queries";
import { STATUS_LABELS } from "@/features/attendance/types";
import { requireAdmin } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { todayInDhaka } from "@/lib/dates";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const place = (await getPlaces()).find((item) => item.id === id);
  if (!place) return new Response("Not found", { status: 404 });

  const records = await getAllRecords(place.id);
  const csv = toCsv([
    ["Place", "Date", "Session", "Status"],
    ...records.map((record) => [place.name, record.date, record.session_no, STATUS_LABELS[record.status]]),
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="attendance-${todayInDhaka()}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
