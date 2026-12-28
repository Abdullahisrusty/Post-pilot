// Flip CUSTOM_DOMAIN to "gritreach.com" once purchased & verified on Cloudflare Pages.
const CUSTOM_DOMAIN = "";

export const BRAND_NAME = "Post Pilot";
export const PAGES_PREVIEW_ORIGIN = "https://post-pilot-3vm.pages.dev";
export const SITE_DOMAIN = CUSTOM_DOMAIN || "post-pilot-3vm.pages.dev";
export const SITE_ORIGIN = CUSTOM_DOMAIN ? `https://${CUSTOM_DOMAIN}` : PAGES_PREVIEW_ORIGIN;
export const CONTACT_EMAIL = CUSTOM_DOMAIN
  ? `hello@${CUSTOM_DOMAIN}`
  : "noreply@post-pilot-3vm.pages.dev";
export const PRIVACY_EMAIL = CUSTOM_DOMAIN
  ? `privacy@${CUSTOM_DOMAIN}`
  : "noreply@post-pilot-3vm.pages.dev";

export const ALLOWED_WEB_ORIGINS = [
  ...(CUSTOM_DOMAIN ? [`https://${CUSTOM_DOMAIN}`, `https://www.${CUSTOM_DOMAIN}`] : []),
  PAGES_PREVIEW_ORIGIN,
];

export function buildAllowedOriginsSet(url, env = null) {
  const allowed = new Set(ALLOWED_WEB_ORIGINS);
  if (url?.origin) allowed.add(url.origin);

  if (env?.CF_PAGES_URL) {
    try {
      allowed.add(new URL(env.CF_PAGES_URL).origin);
    } catch {
      // Ignore malformed CF_PAGES_URL
    }
  }

  const host = String(url?.hostname || "").toLowerCase();
  if (host === "localhost" || host === "127.0.0.1") {
    allowed.add("http://localhost:5173");
    allowed.add("http://127.0.0.1:5173");
    allowed.add("http://localhost:8788");
    allowed.add("http://127.0.0.1:8788");
  }

  return allowed;
}
