// Remembers where the visitor came from (UTM / gclid) for the whole visit, so the form and chat can report it.
const KEY = "md_src";
const FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "gclid"] as const;

export type Source = Partial<Record<(typeof FIELDS)[number] | "referrer", string>>;

export function getSource(): Source {
  let saved: Source = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
  } catch {}
  const params = new URLSearchParams(window.location.search);
  const fresh: Source = {};
  for (const f of FIELDS) {
    const v = params.get(f);
    if (v) fresh[f] = v;
  }
  if (Object.keys(fresh).length || !saved.referrer) {
    saved = { ...saved, ...fresh };
    if (!saved.referrer && document.referrer && !document.referrer.includes(window.location.host))
      saved.referrer = document.referrer;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(saved));
    } catch {}
  }
  return saved;
}

export const sourceLabel = (s: Source) =>
  [s.utm_source, s.utm_medium, s.utm_campaign, s.utm_term].filter(Boolean).join(" / ") ||
  (s.gclid ? "google ads" : "") ||
  s.referrer ||
  "";
