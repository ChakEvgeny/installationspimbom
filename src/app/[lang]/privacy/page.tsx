import type { Metadata } from "next";
import { isLocale, site } from "@/config/site";
import { getDictionary } from "@/dictionaries";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: getDictionary(lang).privacy.title, alternates: { canonical: `/${lang}/privacy` } };
}

export default async function Privacy({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  if (!isLocale(lang)) return null;
  const t = getDictionary(lang);
  return (
    <>
      <Header t={t.nav} lang={lang} path="/privacy" />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-3xl font-extrabold">{t.privacy.title}</h1>
        <p className="mt-2 text-sm text-muted">{site.name} · {t.privacy.updated}</p>
        <div className="mt-8 space-y-6">
          {t.privacy.sections.map((s) => (
            <section key={s.h}>
              <h2 className="text-lg font-bold">{s.h}</h2>
              <p className="mt-1 leading-relaxed text-ink-soft">{s.p}</p>
            </section>
          ))}
        </div>
      </main>
      <Footer t={t.footer} lang={lang} />
    </>
  );
}
