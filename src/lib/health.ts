import { site } from "@/config/site";
import { db } from "./supabase";
import { aiReady } from "./ai";
import { esc, tgCall } from "./telegram";
import { mailReady, sendMail, verifyMail } from "./mail";

// Self-check, run from the bot tick: once an hour, every 5 minutes while something is broken.
// Anti-spam: a problem is reported only after 2 failed checks in a row, then repeated at most
// once a day while it lasts; one message when it's fixed.

type Check = { key: string; name: string; run: () => Promise<void> };

const withTimeout = <T,>(p: Promise<T>, ms = 10_000) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`нет ответа ${ms / 1000} с`)), ms))]);

async function expectOk(url: string, init?: RequestInit) {
  const res = await withTimeout(fetch(url, { cache: "no-store", ...init }));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

const CHECKS: Check[] = [
  {
    key: "site",
    name: "Сайт",
    run: async () => {
      for (const l of ["ru", "en", "pt"]) {
        const html = await (await expectOk(`${site.url}/${l}`)).text();
        if (!html.includes("<form")) throw new Error(`/${l}: на странице нет формы заявки`);
      }
    },
  },
  {
    key: "db",
    name: "База (заявки и чаты)",
    run: async () => {
      const { error } = await db().from("leads").select("id", { head: true, count: "exact" }).limit(1);
      if (error) throw new Error(error.message);
      const r = await db().from("chat_threads").select("id", { head: true, count: "exact" }).limit(1);
      if (r.error) throw new Error(r.error.message);
    },
  },
  {
    key: "telegram",
    name: "Telegram-бот",
    run: async () => {
      const me = await tgCall("getMe", {});
      if (!me?.ok) throw new Error(me?.description ?? "бот не отвечает");
      const w = await tgCall("getWebhookInfo", {});
      const info = w?.result ?? {};
      if (!info.url) throw new Error("вебхук не установлен — ответы из Telegram не дойдут до сайта");
      // A fresh delivery error (last 2 hours) with updates piling up = replies are stuck.
      const fresh = info.last_error_date && Date.now() / 1000 - info.last_error_date < 7200;
      if (fresh && (info.pending_update_count ?? 0) > 3)
        throw new Error(`вебхук: ${info.last_error_message ?? "ошибка"}, в очереди ${info.pending_update_count}`);
    },
  },
  {
    key: "ai",
    name: "AI (Anthropic)",
    run: async () => {
      if (!aiReady()) throw new Error("нет ключа ANTHROPIC_API_KEY");
      // Free request: list models. Checks the key and that the API is reachable.
      const res = await withTimeout(
        fetch("https://api.anthropic.com/v1/models?limit=1", {
          headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
        }),
      );
      if (res.status === 401 || res.status === 403) throw new Error("ключ не принят (истёк или удалён)");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
  },
  {
    key: "mail",
    name: "Почта (отправка писем)",
    run: async () => {
      if (!mailReady()) throw new Error("SMTP не настроен");
      await withTimeout(verifyMail(), 15_000);
    },
  },
  {
    key: "ai_errors",
    name: "Автоответы бота",
    run: async () => {
      // Did the bot fail to answer chats it should have answered? Recent unanswered night messages.
      const since = new Date(Date.now() - 3 * 3600_000).toISOString();
      const until = new Date(Date.now() - 20 * 60_000).toISOString();
      const { data, error } = await db()
        .from("chat_threads")
        .select("id, short_id, last_message_at, bot_muted_until")
        .gte("last_message_at", since)
        .lte("last_message_at", until)
        .limit(20);
      if (error) throw new Error(error.message);
      const stuck: string[] = [];
      for (const t of data ?? []) {
        if (t.bot_muted_until && new Date(t.bot_muted_until) > new Date()) continue;
        const { data: last } = await db()
          .from("chat_messages")
          .select("author, created_at")
          .eq("thread_id", t.id)
          .order("id", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (last?.author === "user") stuck.push(`#${t.short_id}`);
      }
      if (stuck.length) throw new Error(`клиент ждёт ответа больше 20 мин: ${stuck.join(", ")}`);
    },
  },
];

type State = { fails: Record<string, number>; alerted: Record<string, number>; last: number; errors: Record<string, string> };

async function load(): Promise<State> {
  const { data } = await db().from("bot_state").select("value").eq("key", "health").maybeSingle();
  try {
    return { fails: {}, alerted: {}, errors: {}, last: 0, ...JSON.parse(data?.value ?? "{}") };
  } catch {
    return { fails: {}, alerted: {}, errors: {}, last: 0 };
  }
}
const save = (s: State) => db().from("bot_state").upsert({ key: "health", value: JSON.stringify(s) });

export async function runHealth(alert: (html: string) => Promise<void>, force = false) {
  const s = await load();
  const broken = Object.values(s.fails).some((n) => n > 0);
  const every = broken ? 5 * 60_000 : 60 * 60_000;
  if (!force && Date.now() - s.last < every) return null;
  s.last = Date.now();
  await save(s); // claim this run first so parallel ticks don't double-check

  const results = await Promise.all(
    CHECKS.map(async (c) => {
      try {
        await c.run();
        return { c, err: null as string | null };
      } catch (e) {
        return { c, err: String((e as Error)?.message ?? e).slice(0, 200) };
      }
    }),
  );

  const newly: string[] = [];
  const fixed: string[] = [];
  for (const { c, err } of results) {
    if (err) {
      s.fails[c.key] = (s.fails[c.key] ?? 0) + 1;
      s.errors[c.key] = err;
      const lastAlert = s.alerted[c.key] ?? 0;
      if (s.fails[c.key] >= 2 && Date.now() - lastAlert > 24 * 3600_000) {
        newly.push(`❌ <b>${esc(c.name)}</b>: ${esc(err)}`);
        s.alerted[c.key] = Date.now();
      }
    } else {
      if (s.alerted[c.key]) fixed.push(`✅ ${esc(c.name)} снова работает`);
      delete s.fails[c.key];
      delete s.alerted[c.key];
      delete s.errors[c.key];
    }
  }
  await save(s);

  if (newly.length || fixed.length) {
    const html = [newly.length ? "🚨 <b>Проверка системы: что-то сломалось</b>" : "🩺 <b>Проверка системы</b>", ...newly, ...fixed].join("\n");
    await alert(html).catch(() => {});
    // If Telegram itself is down, the team won't see it there: send an e-mail too.
    if (newly.length && s.fails.telegram && mailReady() && process.env.SMTP_USER)
      await sendMail({
        to: process.env.SMTP_USER,
        subject: `${site.name} — сбой системы`,
        text: html.replace(/<[^>]+>/g, ""),
        html,
      }).catch(() => {});
  }
  return results.map(({ c, err }) => ({ check: c.key, ok: !err, error: err }));
}

// Short status for the team (/health in Telegram).
export async function healthReport(): Promise<string> {
  const results = (await runHealth(async () => {}, true)) ?? [];
  const names = Object.fromEntries(CHECKS.map((c) => [c.key, c.name]));
  return ["🩺 <b>Проверка системы</b>", ...results.map((r) => (r.ok ? `✅ ${esc(names[r.check])}` : `❌ ${esc(names[r.check])}: ${esc(r.error ?? "")}`))].join("\n");
}
