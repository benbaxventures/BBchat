// The privacy policy and terms live on the website (app/public/privacy.html and terms.html).
// EXPO_PUBLIC_SITE_URL points the app at another copy of the site, e.g. a Vercel preview.
const SITE = (process.env.EXPO_PUBLIC_SITE_URL || "https://bbchat.benbaxco.com").replace(/\/+$/, "");

export const PRIVACY_URL = `${SITE}/privacy`;
export const TERMS_URL = `${SITE}/terms`;
