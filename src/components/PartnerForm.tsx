"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ShownAt from "./ShownAt";
import type { Dictionary } from "@/dictionaries";
import { partnerLanguages, regions } from "@/config/site";

type Props = {
  t: Dictionary["partner"];
  form: Dictionary["form"];
  regionNames: Dictionary["regions"]["names"];
  lang: string;
  buttonClassName?: string;
};

// "Apply as a partner" button that opens a short application form in a dialog.
export default function PartnerForm({ t, form, regionNames, lang, buttonClassName }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error" | "invalid">("idle");
  const [method, setMethod] = useState<keyof Props["form"]["contactFields"]>("whatsapp");

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClose = () => document.body.classList.remove("overflow-hidden");
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  function open() {
    setStatus("idle");
    dialog.current?.showModal();
    document.body.classList.add("overflow-hidden");
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    if (!formEl.checkValidity()) {
      formEl.reportValidity();
      setStatus("invalid");
      return;
    }
    setStatus("sending");
    const data = new FormData(formEl);
    data.set("lang", lang);
    data.set("page", window.location.pathname);
    try {
      const res = await fetch("/api/partner", { method: "POST", body: data });
      if (!res.ok) throw new Error();
      setStatus("done");
      formEl.reset();
    } catch {
      setStatus("error");
    }
  }

  const label = "block text-sm font-semibold";
  const group = "rounded-xl border border-line p-3";
  const check = "flex items-start gap-2 text-sm font-normal";
  const box = "mt-0.5 h-4 w-4 shrink-0 accent-amber-500";

  return (
    <>
      <button type="button" onClick={open} className={buttonClassName}>
        {t.open}
      </button>

      <dialog
        ref={dialog}
        className="m-auto w-[min(100%-1.5rem,44rem)] rounded-3xl bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold">{t.title}</h2>
              <p className="mt-1 text-muted">{t.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label={t.close}
              className="-mr-2 -mt-1 rounded-full p-2 text-2xl leading-none text-muted hover:bg-sand"
            >
              ×
            </button>
          </div>

          {status === "done" ? (
            <div className="mt-6 rounded-2xl bg-sand/60 p-6 text-center text-lg font-semibold">✓ {t.success}</div>
          ) : (
            <form onSubmit={submit} noValidate className="mt-6 grid gap-4 sm:grid-cols-2">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
              <ShownAt />

              <label className={label}>
                {t.name} *
                <input name="name" required maxLength={100} autoComplete="name" className="field mt-1.5" />
              </label>

              <label className={label}>
                {t.kind} *
                <select name="kind" required defaultValue="" className="field mt-1.5">
                  <option value="" disabled>—</option>
                  {(Object.keys(t.kinds) as (keyof typeof t.kinds)[]).map((k) => (
                    <option key={k} value={k}>{t.kinds[k]}</option>
                  ))}
                </select>
              </label>

              <fieldset className={`${group} sm:col-span-2`}>
                <legend className={`${label} px-1`}>{t.trades}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(Object.keys(t.tradeList) as (keyof typeof t.tradeList)[]).map((m) => (
                    <label key={m} className={check}>
                      <input type="checkbox" name="trades" value={m} className={box} />
                      {t.tradeList[m]}
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className={label}>
                {t.experience}
                <select name="experience" defaultValue="" className="field mt-1.5">
                  <option value="">—</option>
                  {(Object.keys(t.experienceOptions) as (keyof typeof t.experienceOptions)[]).map((x) => (
                    <option key={x} value={x}>{t.experienceOptions[x]}</option>
                  ))}
                </select>
              </label>

              <fieldset className={group}>
                <legend className={`${label} px-1`}>{t.languages}</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {(Object.keys(partnerLanguages) as (keyof typeof partnerLanguages)[]).map((l) => (
                    <label key={l} className={check}>
                      <input type="checkbox" name="languages" value={l} defaultChecked={l === lang} className={box} />
                      {partnerLanguages[l]}
                    </label>
                  ))}
                </div>
                <input name="languagesOther" maxLength={100} placeholder={t.languagesOther} className="field mt-2" />
              </fieldset>

              <label className={`${label} sm:col-span-2`}>
                {t.skills}
                <textarea name="skills" rows={3} maxLength={2000} placeholder={t.skillsPlaceholder} className="field mt-1.5" />
              </label>

              <label className={`${label} sm:col-span-2`}>
                {t.certs}
                <input name="certs" maxLength={300} placeholder={t.certsPlaceholder} className="field mt-1.5" />
              </label>

              <fieldset className={`${group} sm:col-span-2`}>
                <legend className={`${label} px-1`}>{t.docs}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(Object.keys(t.docList) as (keyof typeof t.docList)[]).map((d) => (
                    <label key={d} className={check}>
                      <input type="checkbox" name="docs" value={d} className={box} />
                      {t.docList[d]}
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className={`${group} sm:col-span-2`}>
                <legend className={`${label} px-1`}>{t.regions}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {regions.map((r) => (
                    <label key={r} className={check}>
                      <input type="checkbox" name="regions" value={r} className={box} />
                      {regionNames[r]}
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className={`${label} sm:col-span-2`}>
                {t.questions}
                <textarea name="questions" rows={3} maxLength={2000} placeholder={t.questionsPlaceholder} className="field mt-1.5" />
              </label>

              <label className={label}>
                {form.contactMethod}
                <select
                  name="contactMethod"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as typeof method)}
                  className="field mt-1.5"
                >
                  {(Object.keys(form.methods) as (keyof typeof form.methods)[]).map((m) => (
                    <option key={m} value={m}>{form.methods[m]}</option>
                  ))}
                </select>
              </label>

              <label className={label}>
                {form.contactFields[method].label} *
                <input
                  key={method}
                  name="contact"
                  required
                  maxLength={120}
                  type={method === "email" ? "email" : method === "telegram" ? "text" : "tel"}
                  inputMode={method === "email" ? "email" : method === "telegram" ? "text" : "tel"}
                  placeholder={form.contactFields[method].placeholder}
                  className="field mt-1.5"
                />
              </label>

              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="consent" required className={box} />
                <span>
                  {t.consent}{" "}
                  <Link href={`/${lang}/privacy`} className="underline">{form.privacyLink}</Link>. *
                </span>
              </label>

              <div className="sm:col-span-2">
                <button type="submit" disabled={status === "sending"} className="btn-primary w-full sm:w-auto">
                  {status === "sending" ? form.sending : t.submit}
                </button>
                {status === "invalid" && <p className="mt-2 text-sm text-red-700">{form.required}</p>}
                {status === "error" && <p className="mt-2 text-sm text-red-700">{form.error}</p>}
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
