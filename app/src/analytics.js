// BB-15: Google Analytics 4, only with the visitor's consent.
//
// - Off unless the site is built with VITE_GA_MEASUREMENT_ID (e.g. G-ABC123XYZ9) set in Vercel.
//   Without it nothing is loaded and no banner is shown.
// - With it, the app asks first (consent banner). Nothing is loaded from Google until the visitor
//   taps "Allow" (Ghana Data Protection Act 2012; GDPR for visitors from the EU).
// - Only these five events are sent, with no message text, names or phone numbers:
//   new_user, chat_open, message_sent, plugin_used, payment_simulated.
// - The choice is kept on this device (key "bbchat:consent") and can be changed in Settings.

const RAW_ID = import.meta.env?.VITE_GA_MEASUREMENT_ID ?? "";
export const GA_ID = /^G-[A-Z0-9]{4,}$/.test(RAW_ID) ? RAW_ID : "";
const CONSENT_KEY = "bbchat:consent";

let loaded = false;

export const analyticsAvailable = () => Boolean(GA_ID);

/** "granted" | "denied" | null (not asked yet) */
export function getConsent() {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

function gtag() {
  window.dataLayer = window.dataLayer || [];
  // gtag.js expects the arguments object itself, not an array.
  window.dataLayer.push(arguments);
}

function load() {
  if (loaded || !GA_ID || typeof document === "undefined") return;
  loaded = true;
  window[`ga-disable-${GA_ID}`] = false;
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  gtag("js", new Date());
  gtag("config", GA_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}

function clearGaCookies() {
  try {
    for (const c of document.cookie.split(";")) {
      const name = c.split("=")[0].trim();
      if (name === "_ga" || name.startsWith("_ga_")) {
        const host = location.hostname;
        const domains = [
          "",
          host,
          "." + host,
          "." + host.split(".").slice(-2).join("."),
        ];
        for (const d of domains)
          document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
      }
    }
  } catch {
    /* ignore */
  }
}

export function setConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* storage blocked: the choice lasts for this visit only */
  }
  if (!GA_ID) return;
  if (value === "granted") load();
  else {
    window[`ga-disable-${GA_ID}`] = true;
    if (loaded) gtag("consent", "update", { analytics_storage: "denied" });
    clearGaCookies();
  }
}

/** Start analytics on page load if the visitor already said yes on an earlier visit. */
export function initAnalytics() {
  if (GA_ID && getConsent() === "granted") load();
}

/** Send one of the five events. Does nothing without an ID or without consent. */
export function track(name, params = {}) {
  if (!GA_ID || getConsent() !== "granted") return;
  load();
  gtag("event", name, params);
}
