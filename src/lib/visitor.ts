import { cookies } from "next/headers";
import { db } from "./supabase";
import { sha256 } from "./request";
import { esc } from "./telegram";
import { serviceNames } from "./services";

const jobsName = (l: { trades: string[] | null; services: string[] | null }) => serviceNames(l.trades, l.services) || "?";

// One random, httpOnly cookie identifies a browser across the chat and the quote form.
// Only its hash is stored, so the database can't be used to recreate the cookie.
export const VISITOR_COOKIE = "md_chat";
const ONE_YEAR = 60 * 60 * 24 * 365;

export async function visitorToken(create: () => string): Promise<string> {
  const jar = await cookies();
  let token = jar.get(VISITOR_COOKIE)?.value;
  if (!token) token = create();
  jar.set(VISITOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR,
  });
  return token;
}

const DAY = 86_400_000;

// "сегодня", "вчера", "3 дн. назад", "14.11"
export function ago(iso: string): string {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / DAY);
  if (days <= 0) return "сегодня";
  if (days === 1) return "вчера";
  if (days < 30) return `${days} дн. назад`;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Europe/Lisbon" });
}

const shortId = (id: string) => id.slice(0, 6);

// Lines for a Telegram notice about earlier contact from the same browser.
export async function historyForLead(token: string, excludeLeadId: string): Promise<string[]> {
  const hash = sha256(token);
  const lines: string[] = [];
  try {
    const { data: thread } = await db()
      .from("chat_threads")
      .select("id, created_at, last_message_at, contact")
      .eq("guest_hash", hash)
      .maybeSingle();
    if (thread) {
      const { count } = await db()
        .from("chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("thread_id", thread.id)
        .eq("author", "user");
      lines.push(
        `💬 Уже писал в чат #${shortId(thread.id)} — ${count ?? 0} сообщ., первое ${ago(thread.created_at)}, последнее ${ago(thread.last_message_at)}`,
      );
    }
    const { data: leads } = await db()
      .from("leads")
      .select("id, created_at, trades, services")
      .eq("visitor_hash", hash)
      .neq("id", excludeLeadId)
      .order("created_at", { ascending: false })
      .limit(3);
    if (leads?.length)
      lines.push(
        `🔁 Повторная заявка. Раньше: ${leads.map((l) => `${esc(jobsName(l))} (${ago(l.created_at)})`).join(", ")}`,
      );
  } catch (e) {
    console.error("visitor history (lead) failed", e);
  }
  return lines;
}

export async function leadsForThread(token: string): Promise<string[]> {
  try {
    const { data: leads } = await db()
      .from("leads")
      .select("created_at, trades, services, name, contact")
      .eq("visitor_hash", sha256(token))
      .order("created_at", { ascending: false })
      .limit(3);
    if (!leads?.length) return [];
    const l = leads[0];
    return [
      `📝 Уже оставлял заявку ${ago(l.created_at)}: ${esc(jobsName(l))} — ${esc(l.name)}, ${esc(l.contact)}${leads.length > 1 ? ` (всего заявок: ${leads.length})` : ""}`,
    ];
  } catch (e) {
    console.error("visitor history (chat) failed", e);
    return [];
  }
}
