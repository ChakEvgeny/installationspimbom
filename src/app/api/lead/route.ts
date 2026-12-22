import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { confirmLead, takeButton } from "@/lib/leads";
import { regions, serviceKeys, trades } from "@/config/site";
import { serviceNames } from "@/lib/services";
import { db, PHOTO_BUCKET } from "@/lib/supabase";
import { clean } from "@/lib/request";
import { esc, sendPhotos, telegramReady } from "@/lib/telegram";
import { notifyInTopic } from "@/lib/topics";
import { newToken } from "@/lib/chat";
import { sha256 } from "@/lib/request";
import { historyForLead, visitorToken } from "@/lib/visitor";
import { filledTooFast, ipHash, linkCount, recentByIp } from "@/lib/antispam";


const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 1_500_000; // photos are compressed in the browser first

const pick = <T extends string>(v: string, allowed: readonly T[]): T | null =>
  (allowed as readonly string[]).includes(v) ? (v as T) : null;

const many = (form: FormData, key: string, allowed: readonly string[]) =>
  [...new Set(form.getAll(key).map((v) => clean(v, 40)))].filter((v) => allowed.includes(v));

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "bad_request" }, { status: 400 });
  if (clean(form.get("website"))) return Response.json({ ok: true }); // honeypot

  const lead = {
    name: clean(form.get("name"), 100),
    contact_method: pick(clean(form.get("contactMethod")), ["whatsapp", "telegram", "phone", "email"] as const),
    contact: clean(form.get("contact"), 120),
    lang: pick(clean(form.get("lang")), ["en", "ru", "pt"] as const) ?? "en",
    preferred_lang: pick(clean(form.get("preferredLang")), ["en", "ru", "pt"] as const),
    trades: many(form, "trades", trades),
    services: many(form, "services", serviceKeys),
    region: pick(clean(form.get("region")), regions),
    location: clean(form.get("location"), 150),
    timing: clean(form.get("when"), 20),
    details: clean(form.get("details"), 3000),
    page: clean(form.get("page"), 300),
    referrer: clean(form.get("referrer"), 300),
    utm: {
      source: clean(form.get("utm_source"), 100),
      medium: clean(form.get("utm_medium"), 100),
      campaign: clean(form.get("utm_campaign"), 150),
      term: clean(form.get("utm_term"), 150),
      gclid: clean(form.get("gclid"), 200),
    },
  };
  if (!lead.name || !lead.contact || !lead.trades.length || !form.get("consent"))
    return Response.json({ error: "required" }, { status: 400 });

  // Bots: answer "ok" so they don't retry, but don't save or notify.
  if (filledTooFast(form) || linkCount(lead.name, lead.details, lead.location) > 2) return Response.json({ ok: true });
  const ip = ipHash(req);
  if ((await recentByIp("leads", ip, 60)) >= 5) return Response.json({ error: "rate_limited" }, { status: 429 });

  const files = form
    .getAll("photos")
    .filter((f): f is File => f instanceof File && f.size > 0 && f.size <= MAX_PHOTO_BYTES && f.type.startsWith("image/"))
    .slice(0, MAX_PHOTOS);

  const id = randomUUID();
  // Same browser cookie as the chat, so both can be matched up in Telegram.
  const token = await visitorToken(newToken);
  const photoPaths: string[] = [];
  try {
    for (const [i, f] of files.entries()) {
      const path = `${id}/${i + 1}.jpg`;
      const { error } = await db().storage.from(PHOTO_BUCKET).upload(path, f, { contentType: f.type });
      if (!error) photoPaths.push(path);
    }
    const { error } = await db().from("leads").insert({ id, ...lead, photos: photoPaths, visitor_hash: sha256(token), ip_hash: ip });
    if (error) throw error;
  } catch (e) {
    // Still try Telegram so the request isn't lost if the database is down.
    console.error("lead save failed", e);
    if (!telegramReady()) return Response.json({ error: "server" }, { status: 500 });
  }

  if (telegramReady()) {
    const u = lead.utm;
    const source = [u.source, u.medium, u.campaign, u.term].filter(Boolean).join(" / ") || lead.referrer || "прямой заход";
    const history = await historyForLead(token, id);
    const text = [
      `🔧 <b>Новая заявка</b> · сайт ${lead.lang.toUpperCase()}`,
      ...history,
      "",
      `<b>Имя:</b> ${esc(lead.name)}`,
      `<b>Связь:</b> ${esc(lead.contact_method ?? "")} — ${esc(lead.contact)}`,
      lead.preferred_lang ? `<b>Язык общения:</b> ${lead.preferred_lang.toUpperCase()}` : "",
      `<b>Что нужно:</b> ${esc(serviceNames(lead.trades, lead.services))}`,
      `<b>Где:</b> ${esc([lead.region, lead.location].filter(Boolean).join(", "))}`,
      lead.timing ? `<b>Когда:</b> ${esc(({ now: "срочно, сегодня", week: "на этой неделе", flexible: "не срочно" } as Record<string, string>)[lead.timing] ?? lead.timing)}` : "",
      "",
      lead.details ? esc(lead.details) : "",
      "",
      `<i>Источник: ${esc(source)}${u.gclid ? " (Google Ads)" : ""}</i>`,
      files.length ? `<i>Фото: ${files.length}</i>` : "",
    ]
      .filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "")
      .join("\n");
    const { sent } = await notifyInTopic(text, { fixed: "leads" }, { reply_markup: takeButton(id) });
    if (sent[0]) await db().from("leads").update({ tg_chat: sent[0].chat, tg_msg_id: sent[0].id, tg_topic_id: sent[0].topic ?? null }).eq("id", id);
    if (files.length)
      for (const s of sent)
        await sendPhotos(
          s.chat,
          files.map((f, i) => ({ name: `${i + 1}.jpg`, data: f })),
          s.id,
          s.topic,
        );
  }
  after(() => confirmLead(id));
  return Response.json({ ok: true });
}
