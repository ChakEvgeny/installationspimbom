// Main business settings. Change the brand and the list of jobs here.

export const locales = ["en", "ru", "pt"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export const isLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

export const site = {
  name: "Pimbom Instalações",
  // Set NEXT_PUBLIC_SITE_URL in Vercel once the domain is connected.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
};

// Official districts (distritos) of mainland Portugal, shown on the site and in the forms.
export const regions = [
  "aveiro",
  "beja",
  "braga",
  "braganca",
  "castelo_branco",
  "coimbra",
  "evora",
  "faro",
  "guarda",
  "leiria",
  "lisboa",
  "portalegre",
  "porto",
  "santarem",
  "setubal",
  "viana_do_castelo",
  "vila_real",
  "viseu",
] as const;
export type Region = (typeof regions)[number];

// What a client can tick in the request form: a trade first, then the jobs inside it.
export const trades = ["plumbing", "electrics", "other"] as const;
export type Trade = (typeof trades)[number];
export const plumbingJobs = ["tap", "toilet", "drain", "appliance", "sealing", "leak", "heater", "system"] as const;
export const electricsJobs = ["socket", "light", "cooker", "fault", "points", "panel", "intercom"] as const;
// Stored as "plumbing:tap", "electrics:other" and so on.
export const serviceKeys = [
  ...plumbingJobs.map((j) => `plumbing:${j}`),
  "plumbing:other",
  ...electricsJobs.map((j) => `electrics:${j}`),
  "electrics:other",
] as readonly string[];

// Languages a partner can tick in the partner form (native names, same in every site language).
export const partnerLanguages = {
  pt: "Português",
  en: "English",
  ru: "Русский",
  uk: "Українська",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  nl: "Nederlands",
  zh: "中文",
  hi: "हिन्दी",
  ar: "العربية",
} as const;
