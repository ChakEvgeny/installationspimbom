import Link from "next/link";
import { site, type Locale } from "@/config/site";
import type { Dictionary } from "@/dictionaries";

export default function Footer({ t, lang }: { t: Dictionary["footer"]; lang: Locale }) {
  return (
    <footer className="border-t border-line bg-paper pb-24 sm:pb-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:justify-between">
        <span>© 2026 {site.name}. {t.rights}</span>
        <Link href={`/${lang}/privacy`} className="underline">{t.privacy}</Link>
      </div>
    </footer>
  );
}
