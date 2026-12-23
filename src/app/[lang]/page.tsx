import { electricsJobs, isLocale, plumbingJobs, regions, site } from "@/config/site";
import { getDictionary } from "@/dictionaries";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import LeadForm from "@/components/LeadForm";
import PartnerForm from "@/components/PartnerForm";
import OpenChatButton from "@/components/OpenChatButton";
import HeroArt from "@/components/HeroArt";


export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) return null;
  const t = getDictionary(lang);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: t.meta.title,
    description: t.meta.description,
    serviceType: "Plumbing and electrical repairs at home",
    areaServed: { "@type": "Country", name: "Portugal" },
    availableLanguage: ["en", "ru", "pt"],
    provider: { "@type": "Organization", name: site.name, url: site.url },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Header t={t.nav} lang={lang} />
      <main>
        {/* Hero */}
        <section className="overflow-hidden bg-ink text-white">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-12 sm:py-20 md:grid-cols-[1.25fr_1fr]">
            <div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-amber">{t.hero.badge}</span>
                <span className="rounded-full bg-amber px-3 py-1 text-sm font-semibold text-ink">{t.hero.slogan}</span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-white">{t.hero.guarantee}</span>
              </div>
              <h1 className="mt-4 text-4xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-6xl">
                {t.hero.title}
              </h1>
              <p className="mt-5 max-w-xl text-lg text-white/75">{t.hero.subtitle}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#request" className="btn-primary">{t.hero.ctaPrimary}</a>
                <OpenChatButton label={t.hero.ctaChat} className="btn-ghost text-white" />
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-xs min-w-0 sm:max-w-sm">
              <div className="absolute -inset-3 rotate-2 rounded-3xl bg-amber" aria-hidden />
              <HeroArt className="relative w-full rounded-3xl" />
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" className="mx-auto max-w-6xl px-4 py-16">
          <SectionTitle title={t.services.title} subtitle={t.services.subtitle} />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <TradeCard title={t.services.plumbing.title} jobs={plumbingJobs.map((j) => t.services.plumbing.items[j])} tone="water" />
            <TradeCard title={t.services.electrics.title} jobs={electricsJobs.map((j) => t.services.electrics.items[j])} tone="amber" />
          </div>
          <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-line bg-white p-5 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-bold">{t.services.other.title}</h3>
              <p className="mt-1 text-sm text-muted">{t.services.other.text}</p>
            </div>
            <a href="#request" className="btn-primary !py-2 !text-sm">{t.hero.ctaPrimary}</a>
          </div>
        </section>

        {/* What to do if */}
        <section id="aid" className="bg-sand">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <SectionTitle title={t.aid.title} subtitle={t.aid.subtitle} />
            <div className="mt-8 grid items-start gap-3 md:grid-cols-2">
              {t.aid.items.map((a) => (
                <details
                  key={a.title}
                  className={`group rounded-2xl border-l-[6px] bg-white ${a.kind === "water" ? "border-water" : a.kind === "power" ? "border-amber" : "border-red-600"}`}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5">
                    <span>
                      <span className={`block text-xs font-bold tracking-wide uppercase ${a.kind === "water" ? "text-water" : a.kind === "power" ? "text-ink-soft" : "text-red-700"}`}>
                        {t.aid.kinds[a.kind as keyof typeof t.aid.kinds]}
                      </span>
                      <span className="mt-1 block font-bold">{a.title}</span>
                    </span>
                    <span className="text-xl text-muted transition group-open:rotate-45">+</span>
                  </summary>
                  <div className="px-5 pb-5">
                    <p className="text-sm text-muted italic">{t.aid.example}: {a.example}</p>
                    <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] marker:font-bold">
                      {a.steps.map((st) => (
                        <li key={st}>{st}</li>
                      ))}
                    </ol>
                    <p className="mt-3 border-t border-line pt-3 text-sm">
                      <b>{t.aid.when}.</b> {a.call}
                    </p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl px-4 py-16">
          <SectionTitle title={t.how.title} />
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {t.how.steps.map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-line bg-white p-6">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-ink font-bold text-amber">{i + 1}</span>
                <h3 className="mt-4 font-bold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Regions */}
        <section id="regions" className="bg-ink text-white">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <SectionTitle title={t.regions.title} subtitle={t.regions.subtitle} dark />
            <ul className="mt-8 flex flex-wrap gap-2">
              {regions.map((r) => (
                <li key={r} className="rounded-full border border-white/20 px-4 py-2 text-sm">{t.regions.names[r]}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Request form */}
        <section id="request" className="mx-auto max-w-4xl px-4 py-16">
          <SectionTitle title={t.form.title} subtitle={t.form.subtitle} />
          <div className="mt-8">
            <LeadForm t={t.form} services={t.services} regionNames={t.regions.names} lang={lang} />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 pb-16">
          <SectionTitle title={t.faq.title} />
          <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-white">
            {t.faq.items.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {f.q}
                  <span className="text-xl text-muted transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Operators */}
        <section id="partners" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-16">
          <div className="flex flex-col items-start justify-between gap-4 rounded-3xl bg-amber p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-extrabold">{t.operators.title}</h2>
              <p className="mt-1 max-w-xl text-ink-soft">{t.operators.text}</p>
            </div>
            <PartnerForm
              t={t.partner}
              form={t.form}
              regionNames={t.regions.names}
              lang={lang}
              buttonClassName="shrink-0 rounded-full bg-ink px-6 py-3 font-semibold text-white hover:bg-ink-soft"
            />
          </div>
        </section>
      </main>
      <Footer t={t.footer} lang={lang} />
    </>
  );
}

function SectionTitle({ title, subtitle, dark }: { title: string; subtitle?: string; dark?: boolean }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className={`mt-3 text-lg ${dark ? "text-white/70" : "text-muted"}`}>{subtitle}</p>}
    </div>
  );
}

function TradeCard({ title, jobs, tone }: { title: string; jobs: readonly { title: string; text: string }[]; tone: "water" | "amber" }) {
  return (
    <div className={`rounded-2xl border border-line border-t-[6px] bg-white p-5 ${tone === "water" ? "border-t-water" : "border-t-amber"}`}>
      <h3 className="text-lg font-bold">{title}</h3>
      <div className="mt-3 divide-y divide-line">
        {jobs.map((j) => (
          <details key={j.title} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium">
              {j.title}
              <span className="text-xl text-muted transition group-open:rotate-45">+</span>
            </summary>
            <p className="pb-3 text-sm text-muted">{j.text}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
