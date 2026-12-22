import { tick } from "@/lib/autoreply";

export const maxDuration = 300;

// Called every minute by Supabase pg_cron. Safe to call more often: it throttles itself
// and only answers chats that are due.
export async function POST() {
  const res = await tick();
  return Response.json(res);
}
export const GET = POST;
