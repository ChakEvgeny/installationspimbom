import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, locales, type Locale } from "@/config/site";

// Picks the visitor's language from the browser for "/" and other paths without a language.
function pickLocale(request: NextRequest): Locale {
  const header = request.headers.get("accept-language") ?? "";
  const wanted = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { lang } of wanted) {
    // Ukrainian and Belarusian speakers usually read Russian better than Portuguese.
    const mapped = lang === "uk" || lang === "be" ? "ru" : lang;
    if ((locales as readonly string[]).includes(mapped)) return mapped as Locale;
  }
  return defaultLocale;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (hasLocale) return;
  request.nextUrl.pathname = `/${pickLocale(request)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  // Skip API routes, Next internals and files with an extension (images, robots.txt, sitemap.xml).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
