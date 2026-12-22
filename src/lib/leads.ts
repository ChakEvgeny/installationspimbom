import { site } from "@/config/site";
import { getDictionary } from "@/dictionaries";
import { serviceNames } from "./services";
import { db } from "./supabase";
import { aiReady, askClaude } from "./ai";
import { esc, sendMessage, teamGroup } from "./telegram";
import { isEmail, mailReady, refTag, sendMail } from "./mail";

// Form leads: an instant confirmation e-mail to the client, a "✅ Беру" button on the card,
// and a reminder to the team if nobody took the lead within 30 minutes in the daytime.

export const REMIND_AFTER_MIN = 30;
const DAY_FROM = 8;
const DAY_TO = 21;

export type LeadRow = {
  id: string;
  short_id: string;
  name: string;
  contact_method: string | null;
  contact: string;
  lang: string | null;
  preferred_lang: string | null;
  trades: string[] | null;
  services: string[] | null;
  region: string | null;
  location: string | null;
  timing: string | null;
  details: string | null;
  created_at: string;
  handled_at: string | null;
  handled_by: string | null;
  reminded_at: string | null;
  tg_chat: string | null;
  tg_msg_id: number | null;
  tg_topic_id: number | null;
};

const hourLisbon = (d = new Date()) =>
  Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Lisbon" }).format(d)) % 24;
export const isDaytime = (d = new Date()) => {
  const h = hourLisbon(d);
  return h >= DAY_FROM && h < DAY_TO;
};

export const takeButton = (leadId: string) => ({
  inline_keyboard: [[{ text: "✅ Беру заявку", callback_data: `take:${leadId}` }]],
});
const takenButton = (who: string) => ({
  inline_keyboard: [[{ text: `✅ Взял(а): ${who}`.slice(0, 60), callback_data: "noop" }]],
});

export const cardLink = (l: Pick<LeadRow, "tg_chat" | "tg_msg_id" | "tg_topic_id">) => {
  const g = teamGroup();
  if (!g || l.tg_chat !== g || !l.tg_msg_id) return "";
  return `https://t.me/c/${g.replace(/^-100/, "")}/${l.tg_topic_id ? `${l.tg_topic_id}/` : ""}${l.tg_msg_id}`;
};

async function loadLead(id: string): Promise<LeadRow | null> {
  const { data } = await db().from("leads").select("*").eq("id", id).maybeSingle();
  return (data as LeadRow) ?? null;
}

// Posts a short note under the lead card (in its topic, as a reply).
async function noteUnderCard(l: LeadRow, html: string) {
  if (!l.tg_chat) return;
  await sendMessage(l.tg_chat, html, {
    ...(l.tg_msg_id ? { reply_parameters: { message_id: l.tg_msg_id, allow_sending_without_reply: true } } : {}),
    ...(l.tg_topic_id ? { message_thread_id: l.tg_topic_id } : {}),
  });
}

// ---------- 1. Confirmation e-mail ----------

const copy = {
  ru: {
    subject: "Заявка получена",
    hello: (n: string) => `Здравствуйте, ${n}!`,
    thanks: "Спасибо за заявку — мы её получили.",
    day: "Свяжемся с вами в течение часа.",
    night: "Сейчас ночь, поэтому свяжемся с вами утром, после 9:00.",
    summary: "Что вы указали:",
    machine: "Что нужно",
    where: "Где",
    when: "Когда",
    questions: "Чтобы посчитать точнее, подскажите, пожалуйста:",
    replyHint: "Можно просто ответить на это письмо — ответ сразу попадёт к нам.",
    sign: "Pimbom Instalações: сантехника и электрика",
  },
  en: {
    subject: "Request received",
    hello: (n: string) => `Hello ${n},`,
    thanks: "Thank you for your request — we have received it.",
    day: "We will get back to you within an hour.",
    night: "It's night-time here, so we'll get back to you in the morning, after 9:00.",
    summary: "What you told us:",
    machine: "What you need",
    where: "Location",
    when: "When",
    questions: "To give you a more accurate quote, could you tell us:",
    replyHint: "Just reply to this email — it comes straight to us.",
    sign: "Pimbom Instalações: plumbing and electrics",
  },
  pt: {
    subject: "Pedido recebido",
    hello: (n: string) => `Olá ${n},`,
    thanks: "Obrigado pelo seu pedido — já o recebemos.",
    day: "Entraremos em contacto dentro de uma hora.",
    night: "Agora é de noite, por isso entraremos em contacto de manhã, depois das 9:00.",
    summary: "O que nos indicou:",
    machine: "O que precisa",
    where: "Local",
    when: "Quando",
    questions: "Para darmos um orçamento mais preciso, pode indicar-nos:",
    replyHint: "Basta responder a este e-mail — a resposta chega diretamente a nós.",
    sign: "Pimbom Instalações: canalização e eletricidade",
  },
} as const;
type Lang = keyof typeof copy;
// Ticked trades and jobs in the client's language, for the confirmation e-mail.
function jobsFor(lang: Lang, l: LeadRow): string {
  const d = getDictionary(lang);
  const title = (t: string) => (t === "plumbing" ? d.services.plumbing.title : t === "electrics" ? d.services.electrics.title : d.form.other);
  return (l.trades ?? [])
    .map((t) => {
      const items = (t === "plumbing" ? d.services.plumbing.items : d.services.electrics.items) as Record<string, { title: string }>;
      const jobs = (l.services ?? [])
        .filter((s) => s.startsWith(`${t}:`))
        .map((s) => s.split(":")[1])
        .map((j) => (j === "other" ? d.form.other : items[j]?.title ?? j));
      return jobs.length ? `${title(t)}: ${jobs.join("; ")}` : title(t);
    })
    .join(" · ");
}

const langOf = (l: LeadRow): Lang => {
  const x = l.preferred_lang || l.lang || "en";
  return (x in copy ? x : "en") as Lang;
};

// 0–2 short clarifying questions written by the AI; empty if the request is already clear.
async function clarifyingQuestions(l: LeadRow, lang: Lang, facts: string): Promise<string[]> {
  if (!aiReady()) return [];
  const language = { ru: "русском", en: "английском", pt: "португальском (Португалия)" }[lang];
  const system = `Ты — внимательный менеджер ${site.name} (сантехника и электрика на дому в Португалии).
Клиент только что оставил заявку на сайте. Обязательно нужно знать: 1) локацию (город или район), 2) срок — когда нужен мастер, 3) описание задачи (что случилось или что нужно сделать). Желательно: фото, что уже пробовали, есть ли нужные детали.
Задай не больше 2 вопросов — сначала о том обязательном, чего нет в заявке; о желательном — только если обязательное уже есть. Если всего хватает, ничего не пиши.
Пиши на ${language} языке. Очень коротко, без воды: каждый вопрос — одна короткая фраза, по одному в строке, без нумерации, без приветствия, без пояснений, цен и обещаний.
Ответ строго в теге: <q>вопросы или пусто</q>`;
  const out = await askClaude(system, [{ role: "user", content: facts }], 250);
  const inner = out?.match(/<q>([\s\S]*?)<\/q>/)?.[1] ?? "";
  return inner
    .split("\n")
    .map((s) => s.replace(/^[\s\-•*\d.)]+/, "").trim())
    .filter((s) => s.length > 5)
    .slice(0, 2);
}

export async function confirmLead(leadId: string) {
  const l = await loadLead(leadId);
  if (!l || !isEmail(l.contact) || !mailReady()) return;
  const lang = langOf(l);
  const t = copy[lang];
  const d = getDictionary(lang).form;
  const rows: [string, string][] = [
    [t.machine, jobsFor(lang, l)],
    [t.where, [l.location, l.region].filter(Boolean).join(", ")],
    [t.when, l.timing ? (d.whenOptions as Record<string, string>)[l.timing] ?? l.timing : ""],
  ].filter((r): r is [string, string] => Boolean(r[1]));

  const facts = [
    `Что нужно: ${serviceNames(l.trades, l.services) || "не указано"}`,
    `Где: ${[l.location, l.region].filter(Boolean).join(", ") || "не указано"}`,
    `Когда: ${l.timing ?? "не указано"}`,
    `Описание: ${l.details || "нет"}`,
  ].join("\n");
  const questions = await clarifyingQuestions(l, lang, facts).catch(() => []);
  const when = isDaytime() ? t.day : t.night;
  const url = `${site.url}/${lang}`;

  const text = [
    t.hello(l.name),
    "",
    `${t.thanks} ${when}`,
    "",
    t.summary,
    ...rows.map(([k, v]) => `• ${k}: ${v}`),
    ...(questions.length ? ["", t.questions, ...questions.map((q) => `• ${q}`)] : []),
    "",
    t.replyHint,
    "",
    t.sign,
    url,
  ].join("\n");
  const e = (s: string) => esc(s);
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1c1917">
<p>${e(t.hello(l.name))}</p><p>${e(t.thanks)} ${e(when)}</p>
${rows.length ? `<p style="margin-bottom:4px">${e(t.summary)}</p><ul style="margin-top:0">${rows.map(([k, v]) => `<li>${e(k)}: ${e(v)}</li>`).join("")}</ul>` : ""}
${questions.length ? `<div style="margin:12px 0;padding:10px 14px;border-left:3px solid #f59e0b;background:#fffbeb"><p style="margin:0 0 4px">${e(t.questions)}</p><ul style="margin:0">${questions.map((q) => `<li>${e(q)}</li>`).join("")}</ul></div>` : ""}
<p>${e(t.replyHint)}</p>
<p>${e(t.sign)}<br><a href="${url}">${url.replace("https://", "")}</a></p></div>`;

  try {
    await sendMail({ to: l.contact, subject: `${site.name} — ${t.subject} ${refTag(l.short_id)}`, text, html });
    await db().from("leads").update({ confirm_sent_at: new Date().toISOString() }).eq("id", l.id);
    await noteUnderCard(
      l,
      `📧 Клиенту ушло письмо-подтверждение на ${esc(l.contact)}` +
        (questions.length ? `\nБот спросил:\n${questions.map((q) => `• ${esc(q)}`).join("\n")}` : "") +
        "\nЕсли клиент ответит на письмо, ответ придёт сюда.",
    );
  } catch (err) {
    console.error("lead confirmation mail failed", err);
    await noteUnderCard(l, `⚠️ Письмо-подтверждение не ушло: ${esc(String((err as Error)?.message ?? err).slice(0, 150))}`);
  }
}

// A client replied to the confirmation e-mail: show it under the lead card.
export async function leadReplyFromEmail(ref: string, from: string, body: string) {
  const { data } = await db().from("leads").select("*").eq("short_id", ref).limit(1).maybeSingle();
  const l = data as LeadRow | null;
  if (!l) return { ok: false as const, error: "not_found" };
  if (l.contact.trim().toLowerCase() !== from.trim().toLowerCase()) return { ok: false as const, error: "wrong_sender" };
  await noteUnderCard(
    l,
    `✉️ <b>${esc(l.name)} ответил(а) на письмо</b> по заявке:\n\n${esc(body.slice(0, 2500))}\n\n<i>Отвечать — на ${esc(l.contact)}</i>`,
  );
  return { ok: true as const };
}

// ---------- 2. "Беру" button and reminders ----------

export async function takeLead(leadId: string, who: string) {
  const l = await loadLead(leadId);
  if (!l) return { ok: false, text: "Заявка не найдена" };
  if (l.handled_at) return { ok: false, text: `Уже взял(а): ${l.handled_by ?? "кто-то"}` };
  await db().from("leads").update({ handled_at: new Date().toISOString(), handled_by: who, status: "contacted" }).eq("id", l.id);
  return { ok: true, text: "Заявка твоя 👍", markup: takenButton(who) };
}

// Someone wrote a Reply to the lead card: that also counts as "taken".
export async function takeLeadByReply(chat: string, messageId: number, who: string) {
  const { data } = await db()
    .from("leads")
    .select("id, handled_at, tg_chat, tg_msg_id")
    .eq("tg_chat", chat)
    .eq("tg_msg_id", messageId)
    .maybeSingle();
  if (!data || data.handled_at) return null;
  await db().from("leads").update({ handled_at: new Date().toISOString(), handled_by: who, status: "contacted" }).eq("id", data.id);
  return { chat, messageId, markup: takenButton(who) };
}

export async function remindLeads(alert: (html: string) => Promise<void>) {
  if (!isDaytime()) return 0;
  const { data } = await db()
    .from("leads")
    .select("*")
    .is("handled_at", null)
    .is("reminded_at", null)
    .lte("created_at", new Date(Date.now() - REMIND_AFTER_MIN * 60_000).toISOString())
    .gte("created_at", new Date(Date.now() - 2 * 86_400_000).toISOString())
    .limit(5);
  let n = 0;
  for (const l of (data ?? []) as LeadRow[]) {
    // Mark first, so a slow Telegram call can't cause a second reminder.
    const { error } = await db().from("leads").update({ reminded_at: new Date().toISOString() }).eq("id", l.id).is("reminded_at", null);
    if (error) continue;
    const mins = Math.round((Date.now() - new Date(l.created_at).getTime()) / 60_000);
    const age = mins < 120 ? `${mins} мин` : `${Math.round(mins / 60)} ч`;
    const machine = serviceNames(l.trades, l.services);
    const link = cardLink(l);
    await alert(
      [
        `⏰ <b>Заявка ждёт ответа уже ${age}</b>`,
        `${esc(l.name)} · ${esc([machine, l.region].filter(Boolean).join(" · "))}`,
        `Связь: ${esc(l.contact_method ?? "")} — ${esc(l.contact)}`,
        link ? `Карточка: ${link}` : "",
        "Кто берёт — нажмите «✅ Беру заявку» на карточке.",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    n++;
  }
  return n;
}
