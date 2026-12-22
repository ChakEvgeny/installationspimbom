// Small Telegram Bot API helper. Notifications go to every chat in TELEGRAM_CHAT_ID (comma-separated).

const api = (method: string) =>
  `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export const teamChats = (): string[] =>
  (process.env.TELEGRAM_CHAT_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const telegramReady = () =>
  Boolean(process.env.TELEGRAM_BOT_TOKEN) && (teamChats().length > 0 || Boolean((process.env.TELEGRAM_GROUP_ID ?? "").trim()));

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type TgMessage = { message_id: number };

export async function sendMessage(
  chatId: string | number,
  html: string,
  extra: Record<string, unknown> = {},
): Promise<TgMessage | null> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(api("sendMessage"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: html.slice(0, 4000),
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        ...extra,
      }),
    });
    const data = await res.json();
    if (!data.ok) {
      console.error("telegram sendMessage failed", data.description);
      return null;
    }
    return data.result as TgMessage;
  } catch (e) {
    console.error("telegram sendMessage error", e);
    return null;
  }
}

// Sends up to 10 photos as one album, replying to a given message.
export async function sendPhotos(
  chatId: string | number,
  photos: { name: string; data: Blob }[],
  replyTo?: number,
  topicId?: number,
): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN || photos.length === 0) return;
  const form = new FormData();
  form.append("chat_id", String(chatId));
  if (topicId) form.append("message_thread_id", String(topicId));
  if (replyTo) form.append("reply_parameters", JSON.stringify({ message_id: replyTo }));
  form.append(
    "media",
    JSON.stringify(photos.slice(0, 10).map((_, i) => ({ type: "photo", media: `attach://p${i}` }))),
  );
  photos.slice(0, 10).forEach((p, i) => form.append(`p${i}`, p.data, p.name));
  try {
    const method = photos.length === 1 ? "sendPhoto" : "sendMediaGroup";
    if (photos.length === 1) {
      form.delete("media");
      form.append("photo", photos[0].data, photos[0].name);
      form.delete("p0");
    }
    const res = await fetch(api(method), { method: "POST", body: form });
    const data = await res.json();
    if (!data.ok) console.error("telegram photos failed", data.description);
  } catch (e) {
    console.error("telegram photos error", e);
  }
}

// Team group with topics (forum). When TELEGRAM_GROUP_ID is set, every notice goes there,
// each into its own topic; otherwise to the personal chats in TELEGRAM_CHAT_ID.
export const teamGroup = () => (process.env.TELEGRAM_GROUP_ID ?? "").trim();

export async function createTopic(name: string, iconColor = 0x6fb9f0): Promise<number | null> {
  const group = teamGroup();
  if (!group || !process.env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(api("createForumTopic"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: group, name: name.slice(0, 128), icon_color: iconColor }),
    });
    const data = await res.json();
    if (!data.ok) {
      console.error("telegram createForumTopic failed", data.description);
      return null;
    }
    return data.result.message_thread_id as number;
  } catch (e) {
    console.error("telegram createForumTopic error", e);
    return null;
  }
}

// Sends the same notice to every team chat (or into one topic of the team group);
// returns "chatId:messageId" keys so replies can be matched later.
export async function notifyTeam(
  html: string,
  topicId?: number | null,
  more: Record<string, unknown> = {},
): Promise<{ keys: string[]; sent: { chat: string; id: number; topic?: number }[] }> {
  const keys: string[] = [];
  const sent: { chat: string; id: number; topic?: number }[] = [];
  const group = teamGroup();
  const targets = group ? [group] : teamChats();
  for (const chat of targets) {
    const extra = group && topicId ? { message_thread_id: topicId } : {};
    const msg = await sendMessage(chat, html, { ...extra, ...more });
    if (msg) {
      keys.push(`${chat}:${msg.message_id}`);
      sent.push({ chat, id: msg.message_id, topic: group && topicId ? topicId : undefined });
    }
  }
  return { keys, sent };
}

export async function tgCall(method: string, body: Record<string, unknown>) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(api(method), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!data.ok) console.error(`telegram ${method} failed`, data.description);
    return data;
  } catch (e) {
    console.error(`telegram ${method} error`, e);
    return null;
  }
}

// The webhook must also receive button presses (callback_query). Fixes the subscription once if needed.
export async function ensureWebhookUpdates() {
  const info = await tgCall("getWebhookInfo", {});
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  // First run: no webhook yet, so point it at this site.
  const url = (info?.result?.url as string | undefined) || (site.startsWith("https://") ? `${site}/api/telegram` : "");
  const allowed = (info?.result?.allowed_updates as string[] | undefined) ?? [];
  if (!url || !process.env.TELEGRAM_WEBHOOK_SECRET) return false;
  if (info?.result?.url && (allowed.length === 0 || allowed.includes("callback_query"))) return true; // empty = all default types
  const r = await tgCall("setWebhook", { url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
  return Boolean(r?.ok);
}
