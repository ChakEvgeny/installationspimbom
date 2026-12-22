import type { MetadataRoute } from "next";
import { locales, site } from "@/config/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}`]));
  return [
    ...locales.map((l) => ({
      url: `${site.url}/${l}`,
      changeFrequency: "monthly" as const,
      priority: 1,
      alternates: { languages },
    })),
    ...locales.map((l) => ({ url: `${site.url}/${l}/privacy`, priority: 0.2 })),
  ];
}
