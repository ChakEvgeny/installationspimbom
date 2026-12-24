"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/dictionaries";
import { OPEN_CHAT } from "./chat-events";
import { getSource, sourceLabel } from "./tracking";
import { trackLead, isJobSeeker } from "./analytics";

type Msg = { id: number; author: "user" | "team"; body: string; created_at: string };
const SEEN_KEY = "md_chat_seen";

export default function ChatWidget({ t, lang }: { t: Dictionary["chat"]; lang: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [seenId, setSeenId] = useState(() => {
    try {
      return Number(localStorage.getItem(SEEN_KEY) ?? 0);
    } catch {
      return 0;
    }
  });
  const openRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Marks the newest team reply as read (kept in localStorage so the badge survives page changes).
  const markSeen = useCallback((list: Msg[]) => {
    const last = [...list].reverse().find((m) => m.author === "team");
    if (!last) return;
    setSeenId(last.id);
    try {
      localStorage.setItem(SEEN_KEY, String(last.id));
    } catch {}
  }, []);

  const showMessages = useCallback(
    (list: Msg[]) => {
      setMessages(list);
      if (openRef.current) markSeen(list);
    },
    [markSeen],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/chat", { cache: "no-store" });
      const data = await res.json();
      showMessages(data.messages ?? []);
      if (data.contact) setContact((c) => c || data.contact);
    } catch {}
  }, [showMessages]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  const setChatOpen = useCallback(
    (value: boolean) => {
      openRef.current = value;
      setOpen(value);
      if (value) markSeen(messages);
    },
    [markSeen, messages],
  );

  // Poll for replies: often while open, rarely while closed and a conversation exists.
  useEffect(() => {
    if (!open && messages.length === 0) return;
    const id = setInterval(load, open ? 5000 : 30000);
    return () => clearInterval(id);
  }, [open, messages.length, load]);

  const unread = open ? 0 : messages.filter((m) => m.author === "team" && m.id > seenId).length;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const prefill = (e as CustomEvent<{ prefill?: string }>).detail?.prefill;
      setChatOpen(true);
      if (prefill) setText((t) => t || prefill);
      setTimeout(() => inputRef.current?.focus(), 50);
    };
    window.addEventListener(OPEN_CHAT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT, onOpen);
  }, [setChatOpen]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (body.length < 2 || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          body,
          contact,
          lang,
          page: window.location.pathname,
          source: sourceLabel(getSource()),
          website: (e.currentTarget as HTMLFormElement).website?.value ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(res.status === 429 ? "rate" : "fail");
      if (!messages.some((m) => m.author === "user") && !isJobSeeker(body)) trackLead("chat");
      showMessages(data.messages ?? []);
      setText("");
    } catch (err) {
      setError((err as Error).message === "rate" ? t.rateLimited : t.error);
    } finally {
      setSending(false);
    }
  }

  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label={t.open}
          className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-full bg-ink px-5 py-3.5 font-semibold text-white shadow-lg shadow-black/20 transition hover:bg-ink-soft"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M4 5h16v11H8l-4 4V5z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span>{t.open}</span>
          {unread > 0 && (
            <span className="ml-1 rounded-full bg-amber px-2 text-sm font-bold text-ink">{unread}</span>
          )}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={t.title}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-2xl border border-line bg-white shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:h-[600px] sm:max-h-[calc(100dvh-2rem)] sm:w-[380px] sm:rounded-2xl"
        >
          <div className="flex items-start justify-between gap-3 bg-ink px-4 py-3 text-white">
            <div>
              <div className="font-bold">{t.title}</div>
              <div className="text-xs text-white/70">{t.subtitle}</div>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label={t.close}
              className="-mr-1 rounded-full p-1.5 text-2xl leading-none text-white/80 hover:bg-white/10"
            >
              ×
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto bg-paper px-3 py-4">
            <Bubble author="team" name={t.team} body={t.greeting} />
            {messages.map((m) => (
              <Bubble
                key={m.id}
                author={m.author}
                name={m.author === "team" ? t.team : t.you}
                body={m.body}
                time={time(m.created_at)}
              />
            ))}
          </div>

          <form onSubmit={send} className="space-y-2 border-t border-line p-3">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
            {!messages.some((m) => m.author === "user") && (
              <label className="block text-xs text-muted">
                {t.contactLabel}
                <input
                  className="field mt-1 !py-2 !text-[16px]"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={t.contactPlaceholder}
                  maxLength={120}
                />
              </label>
            )}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(hover: hover)").matches) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder={t.placeholder}
                className="field resize-none !py-2"
              />
              <button type="submit" disabled={sending || text.trim().length < 2} className="btn-primary !px-4">
                {t.send}
              </button>
            </div>
            {error && <p className="text-sm text-red-700">{error}</p>}
          </form>
        </div>
      )}
    </>
  );
}

function Bubble({ author, name, body, time }: { author: "user" | "team"; name: string; body: string; time?: string }) {
  const mine = author === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap ${
          mine ? "rounded-br-md bg-amber text-ink" : "rounded-bl-md border border-line bg-white text-ink"
        }`}
      >
        {!mine && <div className="mb-0.5 text-xs font-semibold text-muted">{name}</div>}
        {body}
        {time && <div className="mt-1 text-right text-[11px] opacity-60">{time}</div>}
      </div>
    </div>
  );
}
