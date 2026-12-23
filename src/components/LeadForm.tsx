"use client";

import { useState } from "react";
import Link from "next/link";
import ShownAt from "./ShownAt";
import type { Dictionary } from "@/dictionaries";
import { electricsJobs, plumbingJobs, regions, trades, type Trade } from "@/config/site";
import { getSource } from "./tracking";
import { trackLead } from "./analytics";

const MAX_PHOTOS = 5;

// Tradespeople sometimes fill in the order form to ask for work. Such requests are not counted as ad conversions.
const JOB_SEEKER =
  /\b(i am|i'm|im)\s+(an?\s+)?(electr|plumb|handyman|technician)|\b\d+\s*(years?\s+)?(of\s+)?experience|years? of experience|experience as (an?\s+)?(electr|plumb)|looking for (a\s+)?(job|work)|\b(cv|resume|curriculum)\b|\btrc\b|work permit|procuro (trabalho|emprego)|sou (eletricista|canalizador)|anos de experi[eê]ncia|ищу работу|резюме|опыт работы|я (электрик|сантехник)|лет опыта/i;

// Shrinks a photo to at most 1600 px and JPEG ~0.8 so uploads stay small on mobile data and under Vercel's limit.
async function compress(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("blob"))), "image/jpeg", 0.8),
    );
  } catch {
    return file;
  }
}

type Props = {
  t: Dictionary["form"];
  services: Dictionary["services"];
  regionNames: Dictionary["regions"]["names"];
  lang: string;
};

export default function LeadForm({ t, services, regionNames, lang }: Props) {
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "pro" | "error" | "invalid" | "noTrade">("idle");
  const [photos, setPhotos] = useState<File[]>([]);
  const [picked, setPicked] = useState<Trade[]>([]);
  const [method, setMethod] = useState<keyof Props["t"]["contactFields"]>("whatsapp");
  const toggle = (trade: Trade) => setPicked((p) => (p.includes(trade) ? p.filter((x) => x !== trade) : [...p, trade]));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    if (!picked.length) {
      setStatus("noTrade");
      return;
    }
    if (!formEl.checkValidity()) {
      formEl.reportValidity();
      setStatus("invalid");
      return;
    }
    setStatus("sending");
    const data = new FormData(formEl);
    const isPro = JOB_SEEKER.test(String(data.get("details") ?? ""));
    data.delete("photos");
    for (const f of photos.slice(0, MAX_PHOTOS)) data.append("photos", await compress(f), "photo.jpg");
    const src = getSource();
    for (const [k, v] of Object.entries(src)) if (v) data.set(k, v);
    data.set("lang", lang);
    data.set("page", window.location.pathname);
    try {
      const res = await fetch("/api/lead", { method: "POST", body: data });
      if (!res.ok) throw new Error();
      setStatus(isPro ? "pro" : "done");
      formEl.reset();
      setPhotos([]);
      setPicked([]);
      if (!isPro) trackLead("form");
    } catch {
      setStatus("error");
    }
  }

  if (status === "pro")
    return (
      <div className="rounded-3xl border border-line bg-white p-8 text-center text-lg font-semibold">
        {t.proSuccess}{" "}
        <a href="#partners" className="underline">{t.proLink}</a>
      </div>
    );

  if (status === "done")
    return (
      <div className="rounded-3xl border border-line bg-white p-8 text-center text-lg font-semibold">
        ✓ {t.success}
      </div>
    );

  const label = "block text-sm font-semibold";
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 rounded-3xl border border-line bg-white p-5 sm:grid-cols-2 sm:p-8">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <ShownAt />
      <p className="text-sm text-muted sm:col-span-2">
        {t.proHint}
        <a href="#partners" className="font-semibold text-ink underline">{t.proLink}</a>
      </p>

      <fieldset className="sm:col-span-2">
        <legend className={label}>{t.trade} *</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {trades.map((trade) => {
            const on = picked.includes(trade);
            const tone = trade === "plumbing" ? "border-water bg-water text-white" : trade === "electrics" ? "border-amber bg-amber text-ink" : "border-ink bg-ink text-white";
            return (
              <label key={trade} className={`cursor-pointer rounded-full border-[1.5px] px-5 py-2.5 font-semibold select-none ${on ? tone : "border-line bg-white hover:border-ink"}`}>
                <input type="checkbox" name="trades" value={trade} checked={on} onChange={() => toggle(trade)} className="sr-only" />
                {trade === "plumbing" ? services.plumbing.title : trade === "electrics" ? services.electrics.title : t.other}
              </label>
            );
          })}
        </div>
      </fieldset>

      {picked.includes("plumbing") && (
        <JobPicker
          trade="plumbing"
          legend={`${services.plumbing.title}: ${t.which}`}
          jobs={plumbingJobs.map((j) => [j, services.plumbing.items[j].title] as const)}
          other={t.other}
        />
      )}
      {picked.includes("electrics") && (
        <JobPicker
          trade="electrics"
          legend={`${services.electrics.title}: ${t.which}`}
          jobs={electricsJobs.map((j) => [j, services.electrics.items[j].title] as const)}
          other={t.other}
        />
      )}

      <label className={`${label} sm:col-span-2`}>
        {t.details}
        <textarea name="details" rows={3} maxLength={3000} placeholder={t.detailsPlaceholder} className="field mt-1.5" />
      </label>

      <label className={label}>
        {t.name} *
        <input name="name" required maxLength={100} autoComplete="name" className="field mt-1.5" />
      </label>

      <label className={label}>
        {t.contactMethod}
        <select
          name="contactMethod"
          value={method}
          onChange={(e) => setMethod(e.target.value as typeof method)}
          className="field mt-1.5"
        >
          {(Object.keys(t.methods) as (keyof typeof t.methods)[]).map((m) => (
            <option key={m} value={m}>{t.methods[m]}</option>
          ))}
        </select>
      </label>

      <label className={label}>
        {t.contactFields[method].label} *
        <input
          key={method}
          name="contact"
          required
          maxLength={120}
          type={method === "email" ? "email" : method === "telegram" ? "text" : "tel"}
          inputMode={method === "email" ? "email" : method === "telegram" ? "text" : "tel"}
          autoComplete={method === "email" ? "email" : method === "telegram" ? "off" : "tel"}
          placeholder={t.contactFields[method].placeholder}
          className="field mt-1.5"
        />
      </label>

      <label className={label}>
        {t.language}
        <select name="preferredLang" defaultValue={lang} className="field mt-1.5">
          {(Object.keys(t.languages) as (keyof typeof t.languages)[]).map((l) => (
            <option key={l} value={l}>{t.languages[l]}</option>
          ))}
        </select>
      </label>

      <label className={label}>
        {t.region} *
        <select name="region" required defaultValue="" className="field mt-1.5">
          <option value="">—</option>
          {regions.map((r) => (
            <option key={r} value={r}>{regionNames[r]}</option>
          ))}
        </select>
      </label>

      <label className={label}>
        {t.location}
        <input name="location" maxLength={150} className="field mt-1.5" />
      </label>

      <label className={label}>
        {t.when}
        <select name="when" defaultValue="week" className="field mt-1.5">
          {(Object.keys(t.whenOptions) as (keyof typeof t.whenOptions)[]).map((w) => (
            <option key={w} value={w}>{t.whenOptions[w]}</option>
          ))}
        </select>
      </label>

      <div className="sm:col-span-2">
        <div className={label}>{t.photos}</div>
        <input
          type="file"
          name="photos"
          accept="image/*"
          multiple
          onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS))}
          className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-sand file:px-4 file:py-2 file:font-semibold"
        />
        <p className="mt-1 text-xs text-muted">{t.photosHint}</p>
        {photos.length > 0 && (
          <div className="mt-2 flex gap-2">
            {photos.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={URL.createObjectURL(p)} alt="" className="h-16 w-16 rounded-lg object-cover" />
            ))}
          </div>
        )}
      </div>

      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consent" required className="mt-1 h-4 w-4 accent-amber-500" />
        <span>
          {t.consent}{" "}
          <Link href={`/${lang}/privacy`} className="underline">{t.privacyLink}</Link>. *
        </span>
      </label>

      <div className="sm:col-span-2">
        <button type="submit" disabled={status === "sending"} className="btn-primary w-full sm:w-auto">
          {status === "sending" ? t.sending : t.submit}
        </button>
        {status === "noTrade" && <p className="mt-2 text-sm text-red-700">{t.tradeRequired}</p>}
        {status === "invalid" && <p className="mt-2 text-sm text-red-700">{t.required}</p>}
        {status === "error" && <p className="mt-2 text-sm text-red-700">{t.error}</p>}
      </div>
    </form>
  );
}

// Jobs inside one trade; several can be ticked.
function JobPicker({ trade, legend, jobs, other }: { trade: "plumbing" | "electrics"; legend: string; jobs: (readonly [string, string])[]; other: string }) {
  const tone = trade === "plumbing" ? "has-checked:border-water has-checked:bg-water has-checked:text-white" : "has-checked:border-amber has-checked:bg-amber has-checked:text-ink";
  return (
    <fieldset className={`border-l-4 pl-3 sm:col-span-2 ${trade === "plumbing" ? "border-water" : "border-amber"}`}>
      <legend className="block text-sm font-semibold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...jobs, ["other", other] as const].map(([key, title]) => (
          <label key={key} className={`cursor-pointer rounded-2xl border-[1.5px] border-line bg-white px-3 py-1.5 text-sm font-medium select-none ${tone}`}>
            <input type="checkbox" name="services" value={`${trade}:${key}`} className="sr-only" />
            {title}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
