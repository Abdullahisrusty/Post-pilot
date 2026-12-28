// Flip CUSTOM_DOMAIN to "gritreach.com" once the custom domain is purchased & DNS verified.
const CUSTOM_DOMAIN = "";

export const BRAND_NAME = "Post Pilot";
export const BRAND_TAGLINE = "Know before you post.";
export const PAGES_PREVIEW_ORIGIN = "https://post-pilot-3vm.pages.dev";
export const SITE_DOMAIN = CUSTOM_DOMAIN || "post-pilot-3vm.pages.dev";
export const SITE_ORIGIN = CUSTOM_DOMAIN ? `https://${CUSTOM_DOMAIN}` : PAGES_PREVIEW_ORIGIN;
export const CONTACT_EMAIL = CUSTOM_DOMAIN
  ? `hello@${CUSTOM_DOMAIN}`
  : "[Support email to be configured]";
export const PRIVACY_EMAIL = CUSTOM_DOMAIN
  ? `privacy@${CUSTOM_DOMAIN}`
  : "[Privacy email to be configured]";

export const ALLOWED_ORIGINS = [
  ...(CUSTOM_DOMAIN ? [`https://${CUSTOM_DOMAIN}`, `https://www.${CUSTOM_DOMAIN}`] : []),
  PAGES_PREVIEW_ORIGIN,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8788",
  "http://127.0.0.1:8788",
] as const;

export default BRAND_NAME;
