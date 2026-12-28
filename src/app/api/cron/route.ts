import { sendDue } from "@/features/notifications/reminders";

export const maxDuration = 30;

/** Called by the database's own cron: when something is due, and once every morning (private.schedule_push). */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  try {
    const sent = await sendDue(token, new URL(request.url).searchParams.has("morning"));
    return sent === null ? new Response("Unauthorized", { status: 401 }) : Response.json({ sent });
  } catch (error) {
    console.error("Reminders failed:", (error as Error).message);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
