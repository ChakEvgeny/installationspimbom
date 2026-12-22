import { db } from "./supabase";
import { clientIp, sha256 } from "./request";

// IPs are never stored as-is: only a salted hash, used to rate-limit form spam.
const SALT = process.env.IP_HASH_SALT ?? process.env.TELEGRAM_WEBHOOK_SECRET ?? "pimbom";
export const ipHash = (req: Request) => sha256(`${SALT}:${clientIp(req)}`);

// Forms put the time they were shown into a hidden "t" field; real people need more than a few seconds.
export function filledTooFast(form: FormData, minMs = 3000): boolean {
  const t = Number(form.get("t"));
  if (!t) return false; // old page versions without the field
  return Date.now() - t < minMs;
}

export const linkCount = (...texts: string[]) =>
  texts.join(" ").match(/https?:\/\/|www\.|\[url|<a\s/gi)?.length ?? 0;

// How many rows this IP created in a table within the last `minutes`.
export async function recentByIp(table: "leads" | "partners" | "chat_threads", hash: string, minutes: number) {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const { count, error } = await db()
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", hash)
    .gte("created_at", since);
  if (error) {
    console.error("rate check failed", error);
    return 0; // never block real people because of a database hiccup
  }
  return count ?? 0;
}
