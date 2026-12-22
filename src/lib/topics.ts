import { db } from "./supabase";
import { createTopic, notifyTeam, teamGroup } from "./telegram";

// Fixed topics in the team group: work requests and partner applications.
const FIXED = {
  leads: { name: "📋 Заявки на работу", color: 0xffd67e },
  partners: { name: "🤝 Партнёры и операторы", color: 0x8eee98 },
} as const;

export async function fixedTopic(key: keyof typeof FIXED): Promise<number | null> {
  if (!teamGroup()) return null;
  const { data } = await db().from("tg_topics").select("topic_id").eq("key", key).maybeSingle();
  if (data?.topic_id) return Number(data.topic_id);
  const id = await createTopic(FIXED[key].name, FIXED[key].color);
  if (id) await db().from("tg_topics").upsert({ key, topic_id: id });
  return id;
}

// Every site chat gets its own topic; anything written in it goes to that visitor.
export async function chatTopic(threadId: string, title: string): Promise<number | null> {
  if (!teamGroup()) return null;
  const { data } = await db().from("chat_threads").select("tg_topic_id").eq("id", threadId).maybeSingle();
  if (data?.tg_topic_id) return Number(data.tg_topic_id);
  const id = await createTopic(title);
  if (id) await db().from("chat_threads").update({ tg_topic_id: id }).eq("id", threadId);
  return id;
}

export async function threadOfTopic(topicId: number): Promise<string | null> {
  const { data } = await db().from("chat_threads").select("id").eq("tg_topic_id", topicId).maybeSingle();
  return data?.id ?? null;
}

export const chatTopicTitle = (shortId: string, lang: string | null, contact: string | null) =>
  `💬 #${shortId} · ${(lang ?? "").toUpperCase()}${contact ? ` · ${contact}` : ""}`;

// Sends into a topic; if the topic was deleted in Telegram, forgets it, makes a new one and resends.
export async function notifyInTopic(
  html: string,
  target: { fixed: keyof typeof FIXED } | { thread: string; title: string },
  more: Record<string, unknown> = {},
) {
  const resolve = () => ("fixed" in target ? fixedTopic(target.fixed) : chatTopic(target.thread, target.title));
  let topic = await resolve();
  let res = await notifyTeam(html, topic, more);
  if (!res.keys.length && topic && teamGroup()) {
    if ("fixed" in target) await db().from("tg_topics").delete().eq("key", target.fixed);
    else await db().from("chat_threads").update({ tg_topic_id: null }).eq("id", target.thread);
    topic = await resolve();
    res = await notifyTeam(html, topic, more);
  }
  return res;
}
