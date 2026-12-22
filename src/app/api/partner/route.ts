import { randomUUID } from "node:crypto";
import { partnerLanguages, regions } from "@/config/site";
import { getDictionary } from "@/dictionaries";
import { db } from "@/lib/supabase";
import { clean, sha256 } from "@/lib/request";
import { esc, telegramReady } from "@/lib/telegram";
import { notifyInTopic } from "@/lib/topics";
import { newToken } from "@/lib/chat";
import { visitorToken } from "@/lib/visitor";
import { filledTooFast, ipHash, linkCount, recentByIp } from "@/lib/antispam";

const ru = getDictionary("ru");
const KINDS = Object.keys(ru.partner.kinds);
const TRADES = Object.keys(ru.partner.tradeList);
const DOCS = Object.keys(ru.partner.docList);
const EXPERIENCE = Object.keys(ru.partner.experienceOptions);
const LANGS = ["en", "ru", "pt"];
const PARTNER_LANGS = Object.keys(partnerLanguages);

const pick = (v: string, allowed: readonly string[]) => (allowed.includes(v) ? v : null);
const many = (form: FormData, key: string, allowed: readonly string[]) =>
  [...new Set(form.getAll(key).map((v) => clean(v, 40)))].filter((v) => allowed.includes(v));

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "bad_request" }, { status: 400 });
  if (clean(form.get("website"))) return Response.json({ ok: true }); // honeypot

  const p = {
    name: clean(form.get("name"), 100),
    kind: pick(clean(form.get("kind")), KINDS),
    trades: many(form, "trades", TRADES),
    certs: clean(form.get("certs"), 300),
    experience: pick(clean(form.get("experience")), EXPERIENCE),
    skills: clean(form.get("skills"), 2000),
    questions: clean(form.get("questions"), 2000),
    docs: many(form, "docs", DOCS),
    regions: many(form, "regions", regions),
    languages: [
      ...many(form, "languages", PARTNER_LANGS),
      ...clean(form.get("languagesOther"), 100)
        .split(/[,;\n]/)
        .map((x) => x.trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 5),
    ],
    contact_method: pick(clean(form.get("contactMethod")), ["whatsapp", "telegram", "phone", "email"]),
    contact: clean(form.get("contact"), 120),
    lang: pick(clean(form.get("lang")), LANGS) ?? "en",
    page: clean(form.get("page"), 300),
  };
  if (!p.name || !p.kind || !p.contact || !form.get("consent"))
    return Response.json({ error: "required" }, { status: 400 });

  if (filledTooFast(form) || linkCount(p.name, p.skills, p.questions) > 2) return Response.json({ ok: true });
  const ip = ipHash(req);
  if ((await recentByIp("partners", ip, 60)) >= 3) return Response.json({ error: "rate_limited" }, { status: 429 });

  const id = randomUUID();
  const token = await visitorToken(newToken);
  try {
    const { error } = await db().from("partners").insert({ id, ...p, visitor_hash: sha256(token), ip_hash: ip });
    if (error) throw error;
  } catch (e) {
    console.error("partner save failed", e);
    if (!telegramReady()) return Response.json({ error: "server" }, { status: 500 });
  }

  if (telegramReady()) {
    const t = ru.partner;
    const names = <K extends string>(keys: string[], map: Record<K, string>) =>
      keys.map((k) => map[k as K] ?? k).join(", ");
    const text = [
      `🤝 <b>Заявка на партнёрство</b> · сайт ${p.lang.toUpperCase()}`,
      "",
      `<b>Кто:</b> ${esc(p.name)} — ${esc(t.kinds[p.kind as keyof typeof t.kinds])}`,
      `<b>Связь:</b> ${esc(p.contact_method ?? "")} — ${esc(p.contact)}`,
      p.trades.length ? `<b>Работы:</b> ${esc(names(p.trades, t.tradeList))}` : "",
      p.certs ? `<b>Сертификаты:</b> ${esc(p.certs)}` : "<b>Сертификаты:</b> не указаны",
      p.experience ? `<b>Опыт:</b> ${esc(t.experienceOptions[p.experience as keyof typeof t.experienceOptions])}` : "",
      p.docs.length ? `<b>Документы:</b> ${esc(names(p.docs, t.docList))}` : "",
      p.regions.length ? `<b>Регионы:</b> ${esc(names(p.regions, ru.regions.names))}` : "",
      p.languages.length ? `<b>Языки:</b> ${esc(p.languages.map((l) => (l in partnerLanguages ? partnerLanguages[l as keyof typeof partnerLanguages] : l)).join(", "))}` : "",
      "",
      p.skills ? `<b>Умеет:</b>\n${esc(p.skills)}` : "",
      "",
      p.questions ? `❓ <b>Вопросы:</b>\n${esc(p.questions)}` : "",
    ]
      .filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "")
      .join("\n");
    await notifyInTopic(text, { fixed: "partners" });
  }
  return Response.json({ ok: true });
}
