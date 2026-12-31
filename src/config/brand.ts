// Flip CUSTOM_DOMAIN to "gritreach.com" once the custom domain is purchased & DNS verified.
const CUSTOM_DOMAIN = "gritreach.online";

export const BRAND_NAME = "GritReach";
export const BRAND_TAGLINE = "Know before you post.";
export const PAGES_PREVIEW_ORIGIN = "https://post-pilot-3vm.pages.dev";
export const SITE_DOMAIN = CUSTOM_DOMAIN || "post-pilot-3vm.pages.dev";
export const SITE_ORIGIN = CUSTOM_DOMAIN ? `https://${CUSTOM_DOMAIN}` : PAGES_PREVIEW_ORIGIN;
export const CONTACT_EMAIL = "atom@gritreach.online";
export const PRIVACY_EMAIL = "atom@gritreach.online";

export const ALLOWED_ORIGINS = [
  ...(CUSTOM_DOMAIN ? [`https://${CUSTOM_DOMAIN}`, `https://www.${CUSTOM_DOMAIN}`] : []),
  PAGES_PREVIEW_ORIGIN,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8788",
  "http://127.0.0.1:8788",
] as const;

export default BRAND_NAME;
