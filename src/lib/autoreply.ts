import { site } from "@/config/site";
import { db } from "./supabase";
import { aiReady, askClaude, type AiMessage } from "./ai";
import { businessKnowledge } from "./knowledge";
import { ensureWebhookUpdates, esc, sendMessage, teamChats, teamGroup } from "./telegram";
import { cardLink, remindLeads } from "./leads";
import { healthReport, runHealth } from "./health";
import { isEmail, mailReady, mailTeamReply } from "./mail";
import { chatTopicTitle, notifyInTopic } from "./topics";

// When the bot answers visitors by itself:
//   night (21:00–08:00 Lisbon) — about a minute after their message;
//   day — if nobody from the team answered within 10 minutes.
// A human reply in the chat mutes the bot in that chat for 24 hours.
const NIGHT_FROM = 21;
const NIGHT_TO = 8;
const DAY_WAIT_MIN = 10;
const NIGHT_WAIT_MIN = 1;
const MAX_BOT_REPLIES_PER_DAY = 8;

export function lisbonHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/Lisbon" }).format(d));
}
export const isNight = (d = new Date()) => {
  const h = lisbonHour(d);
  return h >= NIGHT_FROM || h < NIGHT_TO;
};
const lisbonDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(d);

type Verdict = { reply?: string; handoff?: boolean; ready?: boolean; summary?: string };

// Reads the tagged answer; tolerant to extra text around the tags.
function parseVerdict(text: string | null): Verdict | null {
  if (!text) return null;
  const tag = (name: string) => text.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "i"))?.[1]?.trim();
  const yes = (v?: string) => Boolean(v && /^(yes|да|true)/i.test(v));
  const v: Verdict = { reply: tag("reply"), handoff: yes(tag("handoff")), ready: yes(tag("ready")), summary: tag("summary") };
  if (!v.reply && !v.summary) {
    console.error("bot: unparsable answer", text.slice(0, 300));
    return null;
  }
  return v;
}

const SYSTEM = (lang: string) => `Ты — менеджер ${site.name}, который хорошо разбирается в домашней сантехнике и электрике. Ты переписываешься с клиентом в чате на сайте, пока коллеги заняты или ночью. Пиши как живой, внимательный человек, а не как бот со скриптом.

ГЛАВНОЕ ПРАВИЛО — КОРОТКО И ПО ДЕЛУ:
- Пиши коротко, без воды, без вежливых вступлений и рассуждений. Обычно 1–3 коротких предложения.
- Структура типового ответа: «Спасибо, получили ваше сообщение.» (только в первом ответе) → максимум 2 уточняющих вопроса, каждый коротко → один следующий шаг.
- Не больше 2 вопросов за раз. Никаких анкет и длинных объяснений.
- Что нам нужно знать обязательно: 1) локация (город или район), 2) срок — когда нужен мастер, 3) описание задачи (что случилось или что нужно сделать). Спрашивай в первую очередь то из этого, чего ещё нет.
- Желательно, но не обязательно: фото проблемы, что уже пробовали, куплена ли деталь или техника. Об этом — только когда обязательное уже известно.
- Советы и пояснения — только если клиент сам спросил, и тоже в 1–2 фразы.

БЕЗОПАСНОСТЬ — ВАЖНЕЕ ВСЕГО:
- Если прямо сейчас течёт вода, искрит, пахнет гарью или газом — сначала одной-двумя фразами скажи, что сделать немедленно (перекрыть воду, выключить автомат, при газе открыть окна и звонить в аварийную службу или 112), и только потом вопросы.
- Не давай инструкций по самостоятельному ремонту электрики под напряжением и газового оборудования. Газ мы не чиним: при запахе газа — аварийная служба поставщика или 112.

КАК ДУМАТЬ:
- Сначала пойми, что человеку на самом деле нужно (например, «не работает розетка» может быть и розеткой, и автоматом в щитке; «течёт» — кран, сифон, шланг или труба). Если неясно — спроси по-человечески.
- Отвечай на то, что он спросил, своими словами. Подстраивайся под его тон: кто-то пишет одно слово, кто-то длинное письмо.
- Если человек переживает (цена, сроки, грязь, соседи снизу) — успокой по существу.

КАК ПРОДАВАТЬ (ты сильный, но не навязчивый продавец):
- Цель каждого ответа — довести человека до следующего шага: прислать фото и детали через форму, оставить контакт, договориться, что менеджер свяжется. В конце ответа — один понятный следующий шаг.
- Не отпугивай: сначала покажи, что задача понятна и решаема («это как раз наша работа»), потом — детали.
- Не обесценивай работу («это мелочь», «пять минут»): клиенту важно, что к его дому отнесутся серьёзно.
- Если клиент говорит «дорого» или сравнивает с другими — не спорь и не обещай скидок; передай менеджеру.
- Не дави и не торопи («только сегодня» и т.п. — нельзя).

ДАННЫЕ О КОМПАНИИ (это факты, им можно доверять; чего нет в данных — не выдумывай):
${businessKnowledge()}

ГРАНИЦЫ:
- Никогда не говори клиенту о партнёрах, подрядчиках, субподряде, других мастерах и их ценах. Для клиента работу делает ${site.name}.
- Не обсуждай лицензии, сертификаты и допуски мастеров; если клиент спрашивает о них — скажи, что менеджер ответит, и поставь handoff.
- Язык: отвечай на языке клиента (язык сайта: ${lang}; если пишет на другом — на его языке). Без markdown, обычный текст, 1–3 коротких предложения (максимум 4, если клиент задал несколько вопросов).
- Цена: суммы и вилки не называй. Говори, что точную цену назовём до выезда, после описания и фото.
- Нельзя: обещать конкретную дату и время, подтверждать заказ, брать предоплату, называть срок гарантии, обсуждать то, чего нет в данных, как факт. Если нужно — скажи, что коллега подключится (ночью — утром).
- Фото: попроси прислать через форму на сайте (кнопка «Оставить заявку») или ответом на наше письмо.
- Если спросят, бот ли ты, — честно скажи, что ты помощник компании на базе ИИ и что живой специалист подключится.

Ответ верни строго в таком формате (теги обязательны):
<reply>текст клиенту</reply>
<handoff>yes или no</handoff>
<ready>yes или no</ready>
<summary>1–2 предложения по-русски для команды: что нужно клиенту, что уже известно, чего не хватает</summary>
handoff = yes, если просит живого человека или звонок / хочет заказать, договориться о дате или цене / срочная авария / недоволен / без человека не обойтись.
ready = yes, если уже понятно, что и где делать, есть описание или фото и есть как связаться — можно считать.`;

async function conversation(threadId: string): Promise<AiMessage[]> {
  const { data } = await db()
    .from("chat_messages")
    .select("author, body")
    .eq("thread_id", threadId)
    .order("id", { ascending: false })
    .limit(20);
  const msgs = (data ?? []).reverse().map((m) => ({
    role: (m.author === "user" ? "user" : "assistant") as AiMessage["role"],
    content: String(m.body),
  }));
  // The API wants alternating turns starting with the user.
  const merged: AiMessage[] = [];
  for (const m of msgs) {
    if (merged.length && merged[merged.length - 1].role === m.role) merged[merged.length - 1].content += "\n" + m.content;
    else merged.push({ ...m });
  }
  while (merged.length && merged[0].role !== "user") merged.shift();
  return merged;
}

const topicLink = (topicId: number | null) => {
  const g = teamGroup();
  return g && topicId ? `https://t.me/c/${g.replace(/^-100/, "")}/${topicId}` : "";
};

// Calls the team: a post with tags in the group's General topic and a personal message to each TELEGRAM_CHAT_ID.
export async function alertTeam(html: string) {
  const tags = (process.env.TELEGRAM_TEAM_TAGS ?? "").trim();
  const group = teamGroup();
  if (group) await sendMessage(group, tags ? `${html}\n${esc(tags)}` : html);
  for (const chat of teamChats()) if (chat !== group) await sendMessage(chat, html);
}

type ThreadRow = {
  id: string;
  short_id: string;
  contact: string | null;
  lang: string | null;
  tg_topic_id: number | null;
  bot_muted_until: string | null;
  handoff_at: string | null;
};

async function loadThread(threadId: string): Promise<ThreadRow | null> {
  const { data } = await db()
    .from("chat_threads")
    .select("id, short_id, contact, lang, tg_topic_id, bot_muted_until, handoff_at")
    .eq("id", threadId)
    .maybeSingle();
  return data as ThreadRow | null;
}

const muted = (t: ThreadRow) => Boolean(t.bot_muted_until && new Date(t.bot_muted_until) > new Date());

async function maybeAlert(t: ThreadRow, v: Verdict) {
  if (!(v.handoff || v.ready) || t.handoff_at) return;
  await db().from("chat_threads").update({ handoff_at: new Date().toISOString() }).eq("id", t.id);
  const link = topicLink(t.tg_topic_id);
  const why = v.handoff ? "просит живого человека" : "все данные собраны";
  await alertTeam(
    [
      `🔔 <b>Чат #${esc(t.short_id)}: ${why} — отвечай!</b>`,
      v.summary ? esc(v.summary) : "",
      t.contact ? `Контакт: ${esc(t.contact)}` : "",
      link ? `<a href="${link}">Открыть тему</a>` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

// Called right after every new visitor message (chat or e-mail).
// Night: answers now. Day: only checks whether the team must be called; the answer waits for the tick.
export async function onVisitorMessage(threadId: string) {
  if (!aiReady()) return;
  const t = await loadThread(threadId);
  if (!t) return;
  if (isNight() && !muted(t)) {
    await new Promise((r) => setTimeout(r, NIGHT_WAIT_MIN * 30_000));
    await botReply(threadId);
    return;
  }
  const conv = await conversation(threadId);
  if (!conv.length) return;
  const v = parseVerdict(await askClaude(SYSTEM(t.lang ?? "en"), conv, 900));
  if (v) await maybeAlert(t, v);
}

async function botRepliesToday(threadId: string) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db()
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", threadId)
    .eq("by_bot", true)
    .gte("created_at", since);
  return count ?? 0;
}

export async function botReply(threadId: string): Promise<boolean> {
  const t = await loadThread(threadId);
  if (!t || muted(t)) return false;
  // Answer only if the visitor spoke last.
  const { data: last } = await db()
    .from("chat_messages")
    .select("author")
    .eq("thread_id", threadId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last?.author !== "user") return false;
  if ((await botRepliesToday(threadId)) >= MAX_BOT_REPLIES_PER_DAY) return false;

  const conv = await conversation(threadId);
  // Don't retry a failing chat every minute.
  const triedKey = `tried:${threadId}`;
  const tried = await stateGet(triedKey);
  if (tried && Date.now() - Number(tried) < 10 * 60_000) return false;
  await stateSet(triedKey, String(Date.now()));
  const v = parseVerdict(await askClaude(SYSTEM(t.lang ?? "en"), conv, 1200));
  const reply = v?.reply?.trim();
  if (!reply) return false;
  // Hard guard: nothing from the partner base may ever reach a client.
  const leak = await partnerLeak(reply);
  if (leak) {
    console.error("bot reply blocked: partner data", leak);
    await alertTeam(`⚠️ Бот хотел ответить клиенту в чате #${esc(String(threadId).slice(0, 6))}, но в ответе были данные партнёра (${esc(leak)}). Ответ НЕ отправлен — ответьте сами.`);
    return false;
  }

  await db().from("chat_messages").insert({ thread_id: threadId, author: "team", body: reply.slice(0, 2000), by_bot: true });
  await db()
    .from("chat_threads")
    .update({
      last_message_at: new Date().toISOString(),
      ...(v?.handoff ? { bot_muted_until: new Date(Date.now() + 12 * 3_600_000).toISOString() } : {}),
    })
    .eq("id", threadId);

  let mailNote = "";
  if (isEmail(t.contact) && mailReady())
    try {
      await mailTeamReply({ to: t.contact!, lang: t.lang, shortId: t.short_id, body: reply });
      mailNote = " · ✉️ и на почту";
    } catch (e) {
      console.error("bot mail failed", e);
    }
  await notifyInTopic(`🤖 <b>Автоответ</b>${mailNote}\n\n${esc(reply)}`, {
    thread: threadId,
    title: chatTopicTitle(t.short_id, t.lang, t.contact),
  });
  if (v) await maybeAlert(t, v);
  return true;
}

// Called when a person from the team writes in the chat: the bot steps back.
export async function onTeamReply(threadId: string) {
  await db()
    .from("chat_threads")
    .update({ bot_muted_until: new Date(Date.now() + 24 * 3_600_000).toISOString(), handoff_at: null })
    .eq("id", threadId);
}

// Opens a topic for a chat that has none yet and copies the whole conversation into it.
export async function openTopicWithHistory(threadId: string): Promise<boolean> {
  const t = await loadThread(threadId);
  if (!t || !teamGroup()) return false;
  const { data: msgs } = await db()
    .from("chat_messages")
    .select("author, by_bot, body, created_at")
    .eq("thread_id", threadId)
    .order("id", { ascending: true })
    .limit(60);
  const time = (iso: string) =>
    new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(iso));
  const lines = (msgs ?? []).map(
    (m) => `${m.author === "user" ? "👤 Клиент" : m.by_bot ? "🤖 Бот" : "👨 Мы"} · ${time(m.created_at)}\n${esc(String(m.body))}`,
  );
  const head = `📜 <b>История чата #${esc(t.short_id)}</b>${t.contact ? ` · ${esc(t.contact)}` : ""}\n<i>Пишите в эту тему — ответ уйдёт клиенту в чат на сайте${isEmail(t.contact) ? " и на почту" : ""}.</i>`;
  const res = await notifyInTopic([head, ...lines].join("\n\n").slice(0, 3900), {
    thread: threadId,
    title: chatTopicTitle(t.short_id, t.lang, t.contact),
  });
  return res.keys.length > 0;
}

export async function threadByShortId(shortId: string) {
  const { data } = await db().from("chat_threads").select("id, tg_topic_id").eq("short_id", shortId.toLowerCase()).maybeSingle();
  return data as { id: string; tg_topic_id: number | null } | null;
}

// ---------- Every-minute tick ----------

async function stateGet(key: string) {
  const { data } = await db().from("bot_state").select("value").eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? null;
}
async function stateSet(key: string, value: string): Promise<boolean> {
  const { error } = await db().from("bot_state").upsert({ key, value });
  if (error) console.error("bot_state write failed", key, error.message);
  return !error;
}

export async function tick() {
  // Throttle: the endpoint is public, so extra calls do nothing.
  const lastTick = await stateGet("tick_at");
  if (lastTick && Date.now() - Number(lastTick) < 45_000) return { skipped: true };
  // If state can't be saved, do nothing: otherwise every tick would repeat the same work.
  if (!(await stateSet("tick_at", String(Date.now())))) return { skipped: true, error: "state" };

  const done: string[] = [];
  if (aiReady()) {
    const wait = (isNight() ? NIGHT_WAIT_MIN : DAY_WAIT_MIN) * 60_000;
    const before = new Date(Date.now() - wait).toISOString();
    const after = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const { data } = await db()
      .from("chat_threads")
      .select("id")
      .lte("last_message_at", before)
      .gte("last_message_at", after)
      .order("last_message_at", { ascending: false })
      .limit(10);
    for (const row of data ?? []) if (await botReply(row.id)) done.push(row.id);
  }

  // Chats from the last 7 days that have no topic yet (e.g. started before the group existed).
  if (teamGroup()) {
    const { data: orphans } = await db()
      .from("chat_threads")
      .select("id")
      .is("tg_topic_id", null)
      .gte("last_message_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
      .limit(3);
    for (const o of orphans ?? []) await openTopicWithHistory(o.id);
  }

  // Form leads nobody took within 30 minutes (daytime): tag the team.
  const reminded = await remindLeads(alertTeam).catch((e) => (console.error("remindLeads", e), 0));
  // Once: make sure Telegram sends button presses to the webhook.
  if ((await stateGet("webhook_v")) !== "2" && (await ensureWebhookUpdates())) await stateSet("webhook_v", "2");

  // Self-check of the site, database, Telegram, AI and mail (hourly; alerts only on change).
  await runHealth(alertTeam).catch((e) => console.error("health", e));

  // Evening report at 21:00 Lisbon in General: the day's numbers, open leads and chats, service status.
  const todayEv = lisbonDate();
  const hmEv = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Lisbon" }).format(new Date()).replace(":", ""));
  if (hmEv >= 2100 && (await stateGet("evening_date")) !== todayEv && (await stateSet("evening_date", todayEv))) {
    const hoursToday = Math.max(1, Math.ceil(hmEv / 100));
    const html = `${await digest(hoursToday, "🌙 <b>Итоги дня</b>")}\n\n${await healthReport()}`;
    const group = teamGroup();
    if (group) await sendMessage(group, html);
    else for (const c of teamChats()) await sendMessage(c, html);
  }

  // (The morning digest was removed: one report a day, at 21:00.)

  return { replied: done.length, reminded };
}

// ---------- Numbers for the team ----------

async function recentMessages(threadId: string) {
  const { data } = await db()
    .from("chat_messages")
    .select("author, by_bot, body, created_at")
    .eq("thread_id", threadId)
    .order("id", { ascending: false })
    .limit(10);
  return (data ?? []).reverse().map((m) => ({
    from: m.author === "user" ? "client" : m.by_bot ? "bot" : "team",
    at: m.created_at,
    text: String(m.body).slice(0, 400),
  }));
}

export async function teamData(days = 30) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const [leads, threads, partners] = await Promise.all([
    db()
      .from("leads")
      .select("created_at, name, contact, region, location, trades, services, timing, status, utm, referrer")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200),
    db()
      .from("chat_threads")
      .select("id, short_id, contact, lang, source, created_at, last_message_at")
      .gte("last_message_at", since)
      .order("last_message_at", { ascending: false })
      .limit(200),
    db().from("partners").select("created_at, name, kind, trades, certs, experience, docs, skills, regions, languages, contact_method, contact, status, rate_half_day, rate_day, transport_cost, base_location, radius_km, notice, notes").order("created_at", { ascending: false }).limit(100),
  ]);
  const chats = [];
  for (const t of threads.data ?? []) {
    const { data: last } = await db()
      .from("chat_messages")
      .select("author, body, by_bot, created_at")
      .eq("thread_id", t.id)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    chats.push({
      chat: `#${t.short_id}`,
      contact: t.contact,
      lang: t.lang,
      source: t.source,
      started: t.created_at,
      last_at: t.last_message_at,
      waiting_for_us: last?.author === "user",
      last_from: last ? (last.author === "user" ? "client" : last.by_bot ? "bot" : "team") : null,
      last_text: last?.body?.slice(0, 160),
      messages: await recentMessages(t.id),
    });
  }
  return { now: new Date().toISOString(), partners: partners.data ?? [], leads: leads.data ?? [], chats };
}

export async function digest(hours = 24, title = `☀️ <b>Сводка за ${hours} ч</b>`): Promise<string> {
  const d = await teamData(Math.max(1, Math.ceil(hours / 24)));
  const since = Date.now() - hours * 3_600_000;
  const leads = d.leads.filter((l) => new Date(l.created_at).getTime() >= since);
  const newChats = d.chats.filter((c) => new Date(c.started).getTime() >= since);
  const waiting = d.chats.filter((c) => c.waiting_for_us);
  const partners = d.partners.filter((p) => new Date(p.created_at).getTime() >= since);
  const src = (u: unknown, r: unknown) => {
    const utm = (u ?? {}) as Record<string, string>;
    return utm.source || utm.utm_source || (utm.gclid ? "google" : "") || (r ? "ref" : "direct");
  };
  const lines = [
    title,
    `Заявок: <b>${leads.length}</b>${leads.length ? " (" + leads.map((l) => esc(src(l.utm, l.referrer))).join(", ") + ")" : ""}`,
    `Новых чатов: <b>${newChats.length}</b> · Партнёров: <b>${partners.length}</b>`,
    waiting.length
      ? `⏳ Ждут ответа: ${waiting.map((c) => `${esc(c.chat)}${c.contact ? " (" + esc(c.contact) + ")" : ""}`).join(", ")}`
      : "✅ Все чаты отвечены",
  ];
  // Form leads nobody has taken yet ("✅ Беру" not pressed, no Reply on the card).
  const { data: open } = await db()
    .from("leads")
    .select("name, contact, created_at, tg_chat, tg_msg_id, tg_topic_id")
    .is("handled_at", null)
    .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .order("created_at", { ascending: true })
    .limit(10);
  if (open?.length)
    lines.push(
      `📋 Заявки без ответа: <b>${open.length}</b>`,
      ...open.map((l) => {
        const link = cardLink(l);
        const h = Math.round((Date.now() - new Date(l.created_at).getTime()) / 3_600_000);
        return `• ${link ? `<a href="${link}">${esc(l.name)}</a>` : esc(l.name)} — ${esc(l.contact)} (${h < 1 ? "<1" : h} ч)`;
      }),
    );
  else lines.push("✅ Все заявки разобраны");
  return lines.join("\n");
}

export async function answerTeam(question: string): Promise<string> {
  const data = await teamData(30);
  const text = await askClaude(
    `Ты — толковый помощник команды ${site.name} (сантехника и электрика на дому в Португалии) в их Telegram-группе. Отвечай по-русски, как умный коллега: цифры и факты о заявках, чатах и партнёрах бери строго из данных ниже (30 дней), а дальше можешь рассуждать, советовать, что ответить клиенту, на кого обратить внимание, что улучшить. Время в данных — UTC, называй время по Лиссабону. Чего нет в данных — так и скажи. Коротко, без markdown, списки через «•».\nУ каждого чата сайта есть тема в этой группе: писать в неё = отвечать клиенту. Если темы нет или её удалили, команда /topic <номер чата> (например /topic d8bbfe) создаст тему и перенесёт туда всю переписку. Ты сам ничего в группе создавать не можешь — подскажи эту команду.\nПАРТНЁРЫ в данных — вся база (не только 30 дней): сантехники, электрики, мастера и бригады. Когда просят подобрать человека под заказ, ищи по виду работ (trades), сертификатам (certs), региону, языкам (коды: pt, en, ru, uk, es, fr, de, it, nl, zh, hi, ar или свободный текст), документам и опыту; называй имя и контакт, объясни, почему подходит, и кого держать запасным.\n\nО КОМПАНИИ:\n${businessKnowledge()}\n\nДАННЫЕ:\n${JSON.stringify(data).slice(0, 60_000)}`,
    [{ role: "user", content: question }],
    900,
  );
  return text ?? "Не получилось ответить — ИИ недоступен.";
}

// Returns what matched if a text mentions a partner (name, contact or phone digits).
export async function partnerLeak(text: string): Promise<string | null> {
  const { data } = await db().from("partners").select("name, contact");
  const low = text.toLowerCase();
  const digits = text.replace(/\D/g, "");
  for (const p of data ?? []) {
    const name = (p.name ?? "").trim().toLowerCase();
    if (name.length >= 4 && low.includes(name)) return p.name;
    const c = (p.contact ?? "").trim();
    const cd = c.replace(/\D/g, "");
    if (cd.length >= 7 && digits.includes(cd.slice(-9))) return "телефон";
    if (c.includes("@") && low.includes(c.toLowerCase())) return "почта";
  }
  return null;
}
