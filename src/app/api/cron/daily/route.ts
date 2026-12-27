import { cronClient, isCron, sendDaily, sendReminders } from "../shared";

export const maxDuration = 30;

/**
 * Once a day from Vercel (vercel.json). The morning message, and anything the database's cron
 * missed. The visit itself also keeps the free Supabase project from pausing.
 */
export async function GET(request: Request) {
  if (!isCron(request)) return new Response("Unauthorized", { status: 401 });
  try {
    const supabase = cronClient();
    const daily = await sendDaily(supabase);
    return Response.json({ daily, reminders: await sendReminders(supabase) });
  } catch (error) {
    console.error("Daily run failed:", (error as Error).message);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
