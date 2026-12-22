import { replyFromTeam, threadOfNotice } from "@/lib/chat";
import { esc, sendMessage, teamChats, teamGroup, tgCall } from "@/lib/telegram";
import { takeLead, takeLeadByReply } from "@/lib/leads";
import { healthReport } from "@/lib/health";
import { threadOfTopic } from "@/lib/topics";
import { isEmail, mailReady, mailTeamReply } from "@/lib/mail";
import { answerTeam, digest, onTeamReply, openTopicWithHistory, threadByShortId } from "@/lib/autoreply";
import { db } from "@/lib/supabase";
import { aiReady } from "@/lib/ai";

type Update = {
  message?: {
    message_id: number;
    message_thread_id?: number;
    is_topic_message?: boolean;
    chat: { id: number; type?: string };
    from?: { is_bot?: boolean; first_name?: string; username?: string };
    text?: string;
    reply_to_message?: { message_id: number };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { first_name?: string; username?: string };
    message?: { message_id: number; chat: { id: number } };
  };
};

const whoIs = (f?: { first_name?: string; username?: string }) => f?.first_name || (f?.username ? `@${f.username}` : "кто-то");

// Telegram webhook. Set it once with setWebhook and secret_token = TELEGRAM_WEBHOOK_SECRET (see README).
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret)
    return new Response("forbidden", { status: 403 });

  const update = (await req.json().catch(() => null)) as Update | null;
  // "✅ Беру заявку" button on a lead card.
  const cb = update?.callback_query;
  if (cb) {
    const chatId = String(cb.message?.chat.id ?? "");
    const allowed = chatId && (chatId === teamGroup() || teamChats().includes(chatId));
    const leadId = cb.data?.match(/^take:([0-9a-f-]{36})$/)?.[1];
    if (!allowed || !leadId) {
      await tgCall("answerCallbackQuery", { callback_query_id: cb.id });
      return Response.json({ ok: true });
    }
    const r = await takeLead(leadId, whoIs(cb.from));
    await tgCall("answerCallbackQuery", { callback_query_id: cb.id, text: r.text });
    if (r.ok && cb.message)
      await tgCall("editMessageReplyMarkup", { chat_id: chatId, message_id: cb.message.message_id, reply_markup: r.markup });
    return Response.json({ ok: true });
  }

  const msg = update?.message;
  if (!msg || msg.from?.is_bot) return Response.json({ ok: true });
  const chat = String(msg.chat.id);
  const group = teamGroup();
  const inGroup = Boolean(group) && chat === group;

  if (!inGroup && !teamChats().includes(chat)) {
    // Helps with setup: tells the owner which chat id to put into TELEGRAM_CHAT_ID / TELEGRAM_GROUP_ID.
    if (msg.text?.startsWith("/start") || msg.text?.startsWith("/id"))
      await sendMessage(chat, `Chat id: <code>${chat}</code>\nДобавьте его на Vercel (${msg.chat.type === "supergroup" ? "TELEGRAM_GROUP_ID" : "TELEGRAM_CHAT_ID"}).`);
    return Response.json({ ok: true });
  }

  const text = msg.text?.trim();
  if (!text) return Response.json({ ok: true });
  if (text.startsWith("/stats") || text.startsWith("/сводка")) {
    await sendMessage(chat, await digest(24), msg.is_topic_message && msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {});
    return Response.json({ ok: true });
  }
  if (text.startsWith("/health") || text.startsWith("/статус")) {
    await sendMessage(chat, await healthReport(), msg.is_topic_message && msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {});
    return Response.json({ ok: true });
  }
  const topicCmd = text.match(/^\/topic(?:@\w+)?\s+#?([0-9a-f]{6})/i);
  if (topicCmd) {
    const th = await threadByShortId(topicCmd[1]);
    if (!th) await sendMessage(chat, `Чат #${esc(topicCmd[1])} не найден.`);
    else {
      // Start fresh: a new topic with the full history (the old one may have been deleted).
      await db().from("chat_threads").update({ tg_topic_id: null }).eq("id", th.id);
      const ok = await openTopicWithHistory(th.id);
      await sendMessage(chat, ok ? `✓ Тема для #${esc(topicCmd[1])} создана, история перенесена.` : "⚠️ Не получилось создать тему.");
    }
    return Response.json({ ok: true });
  }
  if (text.startsWith("/")) return Response.json({ ok: true });
  const answer = (t: string) =>
    sendMessage(chat, t, {
      reply_parameters: { message_id: msg.message_id },
      ...(msg.is_topic_message && msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}),
    });

  // In the team group: anything written in a chat's topic goes to that visitor.
  let threadId: string | null = null;
  if (inGroup && msg.is_topic_message && msg.message_thread_id) threadId = await threadOfTopic(msg.message_thread_id);
  // Otherwise (personal chat, or the request topics): a Reply to a chat notice.
  const replyTo = msg.reply_to_message?.message_id;
  if (!threadId && replyTo) threadId = await threadOfNotice(chat, replyTo);
  // A question in the group's General topic (or in a private chat, not a reply): the AI answers from the data.
  if (!threadId && ((inGroup && !msg.is_topic_message) || (!inGroup && !replyTo))) {
    if (aiReady()) await answer(esc(await answerTeam(text)));
    return Response.json({ ok: true });
  }
  if (!threadId) {
    // A Reply to a lead card counts as "taken".
    if (replyTo) {
      const t = await takeLeadByReply(chat, replyTo, whoIs(msg.from));
      if (t) await tgCall("editMessageReplyMarkup", { chat_id: chat, message_id: t.messageId, reply_markup: t.markup });
      if (t) return Response.json({ ok: true });
    }
    if (!inGroup && replyTo)
      await answer("Не нашёл чат для этого сообщения. Отвечайте (Reply) на уведомление о сообщении из чата сайта.");
    return Response.json({ ok: true });
  }

  try {
    const thread = await replyFromTeam(threadId, text);
    await onTeamReply(threadId);
    let note = "✓ Доставлено в чат на сайте";
    if (isEmail(thread.contact)) {
      if (!mailReady()) note += "\n✉️ Почта не настроена — письмо не отправлено";
      else
        try {
          await mailTeamReply({ to: thread.contact!, lang: thread.lang, shortId: thread.shortId, body: text });
          note += ` и на почту ${thread.contact}`;
        } catch (e) {
          console.error("mail reply failed", e);
          note += `\n⚠️ Письмо не ушло: ${String((e as Error)?.message ?? e).slice(0, 150)}`;
        }
    }
    await answer(note);
  } catch (e) {
    console.error("team reply failed", e);
    await answer("⚠️ Не удалось сохранить ответ, попробуйте ещё раз.");
  }
  return Response.json({ ok: true });
}
