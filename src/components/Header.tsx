import Link from "next/link";
import { locales, site, type Locale } from "@/config/site";
import type { Dictionary } from "@/dictionaries";

const labels: Record<Locale, string> = { en: "EN", ru: "RU", pt: "PT" };

export default function Header({ t, lang, path = "" }: { t: Dictionary["nav"]; lang: Locale; path?: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href={`/${lang}`} className="flex items-center gap-2 font-extrabold tracking-tight">
          <svg width="32" height="32" viewBox="0 0 64 64" aria-hidden className="shrink-0">
            <rect width="64" height="64" rx="14" fill="#16181d" />
            <path d="M22 14 c-9 13 -13 19 -13 26 a13 13 0 0 0 26 0 c0 -7 -4 -13 -13 -26z" fill="#5aa2ff" />
            <path d="M46 14 l-12 20 h9 l-5 16 l15 -22 h-9z" fill="#f2a900" />
          </svg>
          {site.name}
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-ink-soft md:flex">
          <a href={`/${lang}#services`} className="hover:text-ink">{t.services}</a>
          <a href={`/${lang}#aid`} className="hover:text-ink">{t.aid}</a>
          <a href={`/${lang}#how`} className="hover:text-ink">{t.how}</a>
          <a href={`/${lang}#regions`} className="hover:text-ink">{t.regions}</a>
          <a href={`/${lang}#faq`} className="hover:text-ink">{t.faq}</a>
        </nav>
        <div className="flex items-center gap-3">
          <div className="flex rounded-full border border-line bg-white p-0.5 text-xs font-bold">
            {locales.map((l) => (
              <Link
                key={l}
                href={`/${l}${path}`}
                hrefLang={l}
                aria-current={l === lang ? "page" : undefined}
                className={`rounded-full px-2.5 py-1.5 ${l === lang ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
              >
                {labels[l]}
              </Link>
            ))}
          </div>
          <a href={`/${lang}#request`} className="btn-primary hidden !py-2 !text-sm sm:inline-flex">{t.request}</a>
        </div>
      </div>
    </header>
  );
}
