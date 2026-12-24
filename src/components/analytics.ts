// Google tag and Meta pixel helpers. The Google tag is loaded in the root layout;
// the Meta pixel is loaded only after the visitor accepts cookies.
type Gtag = (...args: unknown[]) => void;

const gtag: Gtag = (...args) => {
  const w = window as unknown as { gtag?: Gtag };
  w.gtag?.(...args);
};

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };

const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "4809530312608885";

function fbq(...args: unknown[]) {
  const w = window as unknown as { fbq?: Fbq };
  w.fbq?.(...args);
}

// Standard Meta pixel bootstrap, run only with consent.
function loadMetaPixel() {
  const w = window as unknown as { fbq?: Fbq; _fbq?: Fbq };
  if (!META_PIXEL_ID || w.fbq) return;
  const n = function (...args: unknown[]) {
    if (n.callMethod) (n.callMethod as (...a: unknown[]) => void)(...args);
    else n.queue!.push(args);
  } as Fbq;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  w.fbq = n;
  w._fbq = n;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  n("init", META_PIXEL_ID);
  n("track", "PageView");
}

// A lead from the quote form or the first chat message.
export function trackLead(source: "form" | "chat") {
  fbq("track", "Lead", { content_name: source });
  gtag("event", "generate_lead", { lead_source: source });
  // "Submit lead form" conversion in Google Ads, e.g. "AW-123456789/AbCdEf". Set it once the ads account exists.
  const sendTo = process.env.NEXT_PUBLIC_GADS_LEAD_SEND_TO ?? "AW-18634739367/D7gnCNTkpswdEKed3rVF";
  if (sendTo) gtag("event", "conversion", { send_to: sendTo, value: 1.0, currency: "EUR" });
}

export function setConsent(granted: boolean) {
  const v = granted ? "granted" : "denied";
  gtag("consent", "update", { ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v });
  if (granted) loadMetaPixel();
  else fbq("consent", "revoke");
}

// Tradespeople sometimes use the order form or the chat to ask for work. Such messages are not counted as ad conversions.
const JOB_SEEKER =
  /\b(i am|i'm|im)\s+(an?\s+)?(electr|plumb|handyman|technician)|\b\d+\s*(years?\s+)?(of\s+)?experience|years? of experience|experience as (an?\s+)?(electr|plumb)|(looking for|need|want|search(ing)? for)\s+(a\s+)?(job|work)|\b(cv|resume|curriculum)\b|\btrc\b|work permit|procuro (trabalho|emprego)|sou (eletricista|canalizador)|anos de experi[eê]ncia|ищу работу|резюме|опыт работы|я (электрик|сантехник)|лет опыта/i;
export function isJobSeeker(text: string) {
  return JOB_SEEKER.test(text);
}
