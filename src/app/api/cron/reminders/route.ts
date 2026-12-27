import { cronClient, isCron, sendReminders } from "../shared";

export const maxDuration = 30;

/** Called by the database's own cron, only when something is due (supabase/cron.sql). */
export async function POST(request: Request) {
  if (!isCron(request)) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ sent: await sendReminders(cronClient()) });
  } catch (error) {
    console.error("Reminders failed:", (error as Error).message);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
