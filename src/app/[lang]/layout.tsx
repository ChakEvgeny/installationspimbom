import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { isLocale, locales, site } from "@/config/site";
import { getDictionary } from "@/dictionaries";
import ChatWidget from "@/components/ChatWidget";
import ConsentBanner from "@/components/ConsentBanner";
import Script from "next/script";
import "../globals.css";

// Google tag (GTM-… or AW-…). Empty until the ads account for this site exists.
const GOOGLE_TAG_ID = process.env.NEXT_PUBLIC_GOOGLE_TAG_ID ?? "GTM-TKJMZNRD";

export const generateStaticParams = () => locales.map((lang) => ({ lang }));

export const viewport: Viewport = { themeColor: "#16181d", width: "device-width", initialScale: 1 };

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = getDictionary(lang).meta;
  return {
    metadataBase: new URL(site.url),
    title: { default: t.title, template: `%s · ${site.name}` },
    description: t.description,
    alternates: {
      canonical: `/${lang}`,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}`])), "x-default": "/en" },
    },
    openGraph: {
      type: "website",
      siteName: site.name,
      title: t.title,
      description: t.description,
      locale: { en: "en_GB", ru: "ru_RU", pt: "pt_PT" }[lang],
    },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang);
  return (
    <html lang={lang}>
      <body className="min-h-dvh">
        {GOOGLE_TAG_ID && (
          <>
            <Script id="google-consent" strategy="beforeInteractive">{`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('consent', 'default', {ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied', analytics_storage:'denied', wait_for_update: 500});
              gtag('js', new Date());
            `}</Script>
            <Script src={`https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_ID}`} strategy="afterInteractive" />
          </>
        )}
        {children}
        <ChatWidget t={t.chat} lang={lang} />
        <ConsentBanner t={t.consent} lang={lang} />
        <Analytics />
      </body>
    </html>
  );
}
