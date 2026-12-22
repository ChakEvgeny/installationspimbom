"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/dictionaries";
import { setConsent } from "./analytics";

const KEY = "pimbom_consent";

export default function ConsentBanner({ t, lang }: { t: Dictionary["consent"]; lang: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    if (saved === "granted") setConsent(true);
    const id = setTimeout(() => setShow(saved === null), 0);
    return () => clearTimeout(id);
  }, []);

  const choose = (granted: boolean) => {
    setConsent(granted);
    try {
      localStorage.setItem(KEY, granted ? "granted" : "denied");
    } catch {}
    setShow(false);
  };

  if (!show) return null;
  return (
    <div className="fixed inset-x-3 bottom-20 z-[60] mx-auto max-w-xl rounded-2xl border border-line bg-white p-4 text-sm shadow-xl sm:bottom-4">
      <p className="text-ink-soft">
        {t.text}{" "}
        <Link href={`/${lang}/privacy`} className="underline">{t.more}</Link>
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => choose(true)} className="btn-primary !px-4 !py-2 !text-sm">{t.accept}</button>
        <button type="button" onClick={() => choose(false)} className="btn-ghost !px-4 !py-2 !text-sm">{t.decline}</button>
      </div>
    </div>
  );
}
