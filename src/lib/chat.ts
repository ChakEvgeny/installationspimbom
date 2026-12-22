import { randomBytes } from "node:crypto";
import { db } from "./supabase";
import { esc, telegramReady } from "./telegram";
import { sha256 } from "./request";
import { ago, leadsForThread } from "./visitor";
import { recentByIp } from "./antispam";
import { chatTopicTitle, notifyInTopic } from "./topics";

export const CHAT_COOKIE = "md_chat";
export const LIMITS = { body: 2000, perTenMin: 8, perDay: 40 };

export type ChatMessage = { id: number; author: "user" | "team"; body: string; created_at: string };
type Thread = { id: string; contact: string | null; lang: string | null; created_at: string; last_message_at: string };

export const newToken = () => randomBytes(24).toString("base64url");

export async function findThread(token: string | undefined): Promise<Thread | null> {
  if (!token) return null;
  const { data } = await db()
    .from("chat_threads")
    .select("id, contact, lang, created_at, last_message_at")
    .eq("guest_hash", sha256(token))
    .maybeSingle();
  return data;
}

export async function threadMessages(threadId: string): Promise<ChatMessage[]> {
  const { data } = await db()
    .from("chat_messages")
    .select("id, author, body, created_at")
    .eq("thread_id", threadId)
    .order("id", { ascending: true })
    .limit(200);
  return (data ?? []) as ChatMessage[];
}

async function recentCount(threadId: string, minutes: number) {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const { count } = await db()
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", threadId)
    .eq("author", "user")
    .gte("created_at", since);
  return count ?? 0;
}

const shortId = (id: string) => id.slice(0, 6);

const topicHint = (mail = false) =>
  process.env.TELEGRAM_GROUP_ID
    ? `<i>Пишите в эту тему — ответ появится у человека в чате на сайте${mail ? " и уйдёт на почту" : ""}.</i>`
    : `<i>Ответьте (Reply) — ответ появится у человека в чате на сайте${mail ? " и уйдёт на почту" : ""}.</i>`;

export async function postFromVisitor(input: {
  token: string;
  body: string;
  contact: string;
  lang: string;
  page: string;
  source: string;
  ipHash: string;
}): Promise<{ ok: true; threadId: string } | { ok: false; status: number; error: string }> {
  let thread = await findThread(input.token);
  const isNew = !thread;
  // Back after a pause of 6+ hours since their previous message.
  const returning =
    thread && Date.now() - new Date(thread.last_message_at).getTime() > 6 * 3_600_000
      ? `🔁 Вернулся · первый контакт ${ago(thread.created_at)}, прошлое сообщение ${ago(thread.last_message_at)}`
      : "";
  if (thread) {
    if ((await recentCount(thread.id, 10)) >= LIMITS.perTenMin || (await recentCount(thread.id, 1440)) >= LIMITS.perDay)
      return { ok: false, status: 429, error: "rate_limited" };
    if (input.contact && input.contact !== thread.contact) {
      await db().from("chat_threads").update({ contact: input.contact }).eq("id", thread.id);
      thread.contact = input.contact;
    }
  } else {
    // At most 5 new chats per hour from one network — stops scripts opening endless threads.
    if ((await recentByIp("chat_threads", input.ipHash, 60)) >= 5) return { ok: false, status: 429, error: "rate_limited" };
    const { data, error } = await db()
      .from("chat_threads")
      .insert({
        guest_hash: sha256(input.token),
        contact: input.contact || null,
        lang: input.lang,
        first_page: input.page,
        source: input.source || null,
        ip_hash: input.ipHash,
      })
      .select("id, contact, lang, created_at, last_message_at")
      .single();
    if (error || !data) {
      console.error("chat thread insert failed", error);
      return { ok: false, status: 500, error: "db" };
    }
    thread = data;
  }

  const { data: msg, error } = await db()
    .from("chat_messages")
    .insert({ thread_id: thread!.id, author: "user", body: input.body, page: input.page })
    .select("id")
    .single();
  if (error || !msg) {
    console.error("chat message insert failed", error);
    return { ok: false, status: 500, error: "db" };
  }
  await db().from("chat_threads").update({ last_message_at: new Date().toISOString() }).eq("id", thread!.id);

  if (telegramReady()) {
    const history = isNew ? await leadsForThread(input.token) : returning ? [returning] : [];
    const lines = [
      `💬 <b>${isNew ? "Новый чат" : "Чат"} #${shortId(thread!.id)}</b> · ${esc(input.lang.toUpperCase())}`,
      thread!.contact ? `Контакт: ${esc(thread!.contact)}` : "",
      ...history,
      isNew && input.source ? `Источник: ${esc(input.source)}` : "",
      "",
      esc(input.body),
      "",
      topicHint(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(thread!.contact ?? "")),
    ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "");
    const { keys } = await notifyInTopic(lines.join("\n"), {
      thread: thread!.id,
      title: chatTopicTitle(shortId(thread!.id), input.lang, thread!.contact),
    });
    if (keys.length) await db().from("chat_messages").update({ tg_messages: keys }).eq("id", msg.id);
  }
  return { ok: true, threadId: thread!.id };
}

// Finds which chat thread a Telegram notice belongs to.
export async function threadOfNotice(chat: string | number, messageId: number): Promise<string | null> {
  const { data } = await db()
    .from("chat_messages")
    .select("thread_id")
    .contains("tg_messages", [`${chat}:${messageId}`])
    .limit(1)
    .maybeSingle();
  return data?.thread_id ?? null;
}

export async function replyFromTeam(threadId: string, body: string) {
  const { error } = await db()
    .from("chat_messages")
    .insert({ thread_id: threadId, author: "team", body: body.slice(0, LIMITS.body) });
  if (error) throw error;
  await db().from("chat_threads").update({ last_message_at: new Date().toISOString() }).eq("id", threadId);
  const { data } = await db().from("chat_threads").select("contact, lang").eq("id", threadId).maybeSingle();
  return { shortId: shortId(threadId), contact: (data?.contact as string | null) ?? null, lang: (data?.lang as string | null) ?? null };
}

// A visitor answered our e-mail. The reply lands in the same chat (site + Telegram).
export async function postFromEmail(input: { ref: string; from: string; body: string }) {
  const { data: thread } = await db()
    .from("chat_threads")
    .select("id, contact, lang")
    .eq("short_id", input.ref)
    .maybeSingle();
  if (!thread) return { ok: false as const, error: "unknown_ref" };
  // Only the address the visitor gave us may write into their chat.
  if ((thread.contact ?? "").trim().toLowerCase() !== input.from.trim().toLowerCase())
    return { ok: false as const, error: "sender_mismatch" };
  if ((await recentCount(thread.id, 1440)) >= LIMITS.perDay) return { ok: false as const, error: "rate_limited" };

  const body = input.body.slice(0, LIMITS.body);
  const { data: msg, error } = await db()
    .from("chat_messages")
    .insert({ thread_id: thread.id, author: "user", body, page: "email" })
    .select("id")
    .single();
  if (error || !msg) return { ok: false as const, error: "db" };
  await db().from("chat_threads").update({ last_message_at: new Date().toISOString() }).eq("id", thread.id);

  if (telegramReady()) {
    const html = [
      `📧 <b>Ответ по почте · чат #${shortId(thread.id)}</b> · ${esc(String(thread.lang ?? "").toUpperCase())}`,
      `От: ${esc(input.from)}`,
      "",
      esc(body),
      "",
      topicHint(true),
    ].join("\n");
    const { keys } = await notifyInTopic(html, {
      thread: thread.id,
      title: chatTopicTitle(shortId(thread.id), thread.lang, thread.contact),
    });
    if (keys.length) await db().from("chat_messages").update({ tg_messages: keys }).eq("id", msg.id);
  }
  return { ok: true as const, threadId: thread.id as string };
}
