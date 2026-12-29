import { BRAND_NAME, CONTACT_EMAIL, PRIVACY_EMAIL, SITE_DOMAIN, SITE_ORIGIN } from "./brand";

/**
 * Single source of truth for legal / operator identity details shown in the
 * footer, legal pages, and grievance section.
 *
 * Live URLs remain anchored on post-pilot-3vm.pages.dev until a custom domain is verified.
 */
export const LEGAL = {
  brandName: BRAND_NAME,
  siteDomain: SITE_DOMAIN,
  siteOrigin: SITE_ORIGIN,
  operator: "GritReach (Independent Project)",
  jurisdiction: "India",
  supportEmail: CONTACT_EMAIL,
  privacyEmail: PRIVACY_EMAIL,
  grievanceOfficer: {
    name: "GritReach Support",
    designation: "Grievance Officer",
    email: PRIVACY_EMAIL,
    hours: "Monday to Friday, 10:00 to 18:00 IST",
  },
  lastUpdated: "29 December 2026",
  policyVersion: "2026-12-29",
};

/** True if a legal value is still an unfilled [placeholder]. */
export function isPlaceholder(value: string): boolean {
  return /^\[.*\]$/.test(value.trim());
}

/** True while any business / grievance field is still a placeholder. */
export function hasLegalPlaceholders(): boolean {
  const g = LEGAL.grievanceOfficer;
  return [
    LEGAL.operator,
    LEGAL.jurisdiction,
    LEGAL.supportEmail,
    LEGAL.privacyEmail,
    g.name,
    g.email,
  ].some(isPlaceholder);
}
