import nodemailer from "nodemailer";
import { site } from "@/config/site";

// Outgoing mail through Gmail / Google Workspace SMTP with an app password.
// SMTP_USER = the Google account (e.g. info@pimbom.com), SMTP_PASS = its 16-letter app password.
// MAIL_FROM is optional; it must be that account or one of its "Send mail as" addresses.

export const mailReady = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
export const isEmail = (s: string | null | undefined) => Boolean(s && EMAIL_RE.test(s.trim()));

let transport: nodemailer.Transporter | null = null;
function smtp() {
  transport ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: process.env.SMTP_USER?.trim(), pass: process.env.SMTP_PASS?.replace(/\s+/g, "") },
  });
  return transport;
}

const fromAddress = () => process.env.MAIL_FROM || `${site.name} <${process.env.SMTP_USER}>`;
const replyAddress = () => (fromAddress().match(/<([^>]+)>/)?.[1] ?? fromAddress()).trim();

// The tag in the subject is how replies find their way back to the right chat.
export const refTag = (shortId: string) => `[#${shortId}]`;
export const refFromSubject = (subject: string) => subject.match(/\[#([0-9a-f]{6})\]/i)?.[1]?.toLowerCase() ?? null;

const copy = {
  ru: {
    subject: "Ответ на ваш вопрос",
    hello: "Здравствуйте!",
    intro: "Вы писали нам в чат на нашем сайте. Наш ответ:",
    outro: "Можно просто ответить на это письмо или продолжить переписку в чате на сайте.",
  },
  en: {
    subject: "Reply to your message",
    hello: "Hello,",
    intro: "You wrote to us in the chat on our website. Here is our reply:",
    outro: "You can simply reply to this email or continue in the chat on the website.",
  },
  pt: {
    subject: "Resposta à sua mensagem",
    hello: "Olá,",
    intro: "Escreveu-nos no chat do nosso site. A nossa resposta:",
    outro: "Pode responder diretamente a este e-mail ou continuar a conversa no chat do site.",
  },
} as const;

export const verifyMail = () => smtp().verify();

export async function sendMail(m: { to: string; subject: string; text: string; html: string }) {
  await smtp().sendMail({ from: fromAddress(), replyTo: replyAddress(), to: m.to.trim(), subject: m.subject, text: m.text, html: m.html });
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function mailTeamReply(input: { to: string; lang: string | null; shortId: string; body: string }) {
  const lang = (input.lang && input.lang in copy ? input.lang : "en") as keyof typeof copy;
  const t = copy[lang];
  const url = `${site.url}/${lang}`;
  const text = [t.hello, "", t.intro, "", input.body, "", t.outro, url, "", site.name].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1c1917">
<p>${t.hello}</p><p>${t.intro}</p>
<blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #f59e0b;background:#fffbeb">${escHtml(input.body).replace(/\n/g, "<br>")}</blockquote>
<p>${t.outro}<br><a href="${url}">${url.replace("https://", "")}</a></p>
<p>${site.name}</p></div>`;
  await smtp().sendMail({
    from: fromAddress(),
    replyTo: replyAddress(),
    to: input.to.trim(),
    subject: `${site.name} — ${t.subject} ${refTag(input.shortId)}`,
    text,
    html,
  });
}

// Cuts the quoted letter out of an e-mail reply (any language): everything from the
// "<date>, <name> <address>:" header line or the first ">" line on.
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) break;
    if (/<[^>\s]+@[^>\s]+>[^<]{0,40}:?\s*$/.test(l) && /\d/.test(l)) break;
    if (/^(On|Em|El|Le|Am)\s.+(wrote|escreveu|escribió|a écrit|schrieb):?\s*$/i.test(l)) break;
    if (/(пишет|написал|написала):?\s*$/i.test(l)) break;
    if (/^-{2,}\s*(Original Message|Mensagem original|Исходное сообщение)?/i.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}
