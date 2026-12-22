import { after } from "next/server";
import { onVisitorMessage } from "@/lib/autoreply";
import { cookies } from "next/headers";
import { CHAT_COOKIE, LIMITS, findThread, newToken, postFromVisitor, threadMessages } from "@/lib/chat";
import { clean } from "@/lib/request";
import { ipHash, linkCount } from "@/lib/antispam";


export async function GET() {
  const token = (await cookies()).get(CHAT_COOKIE)?.value;
  try {
    const thread = await findThread(token);
    if (!thread) return Response.json({ messages: [], contact: "" });
    return Response.json({ messages: await threadMessages(thread.id), contact: thread.contact ?? "" });
  } catch {
    return Response.json({ messages: [], contact: "" });
  }
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data) return Response.json({ error: "bad_request" }, { status: 400 });
  if (clean(data.website)) return Response.json({ ok: true }); // honeypot: bots fill hidden fields

  const body = clean(data.body, LIMITS.body);
  if (body.length < 2) return Response.json({ error: "empty" }, { status: 400 });
  if (linkCount(body) > 3) return Response.json({ error: "links" }, { status: 400 });
  const lang = ["en", "ru", "pt"].includes(data.lang) ? data.lang : "en";

  const jar = await cookies();
  let token = jar.get(CHAT_COOKIE)?.value;
  if (!token) token = newToken();

  try {
    const res = await postFromVisitor({
      token,
      body,
      contact: clean(data.contact, 120),
      lang,
      page: clean(data.page, 300),
      source: clean(data.source, 300),
      ipHash: ipHash(req),
    });
    if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
    after(() => onVisitorMessage(res.threadId));
  } catch (e) {
    console.error("chat post failed", e);
    return Response.json({ error: "server" }, { status: 500 });
  }

  jar.set(CHAT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  const thread = await findThread(token);
  return Response.json({ ok: true, messages: thread ? await threadMessages(thread.id) : [] });
}
