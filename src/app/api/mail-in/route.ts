import { after } from "next/server";
import { onVisitorMessage } from "@/lib/autoreply";
import { postFromEmail } from "@/lib/chat";
import { isEmail, stripQuoted } from "@/lib/mail";
import { leadReplyFromEmail } from "@/lib/leads";

// Called by the Google Apps Script that watches the info@ inbox (see docs/mail-in.gs).
// Header x-mail-secret must equal MAIL_IN_SECRET.
export async function POST(req: Request) {
  const secret = process.env.MAIL_IN_SECRET;
  if (!secret || req.headers.get("x-mail-secret") !== secret) return new Response("forbidden", { status: 403 });

  const data = (await req.json().catch(() => null)) as { ref?: string; from?: string; body?: string } | null;
  const ref = data?.ref?.toLowerCase().trim() ?? "";
  const from = data?.from?.trim() ?? "";
  const body = stripQuoted(data?.body ?? "");
  if (!/^[0-9a-f]{6}$/.test(ref) || !isEmail(from) || !body) return Response.json({ ok: false, error: "bad_input" }, { status: 400 });

  const res = await postFromEmail({ ref, from, body });
  if (res.ok) {
    after(() => onVisitorMessage(res.threadId));
    return Response.json(res);
  }
  // Not a chat: maybe a reply to a lead confirmation e-mail.
  const lr = await leadReplyFromEmail(ref, from, body);
  if (lr.ok) return Response.json(lr);
  return Response.json(res, { status: 422 });
}
