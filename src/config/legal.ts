import { BRAND_NAME, CONTACT_EMAIL, PRIVACY_EMAIL, SITE_DOMAIN, SITE_ORIGIN } from "./brand";

/**
 * Single source of truth for legal / business identity details shown in the
 * footer, legal pages, and grievance section.
 *
 * Values wrapped in [square brackets] are placeholders to verify before public launch.
 * Live URLs remain anchored on post-pilot-3vm.pages.dev until a custom domain is verified.
 */
export const LEGAL = {
  brandName: BRAND_NAME,
  siteDomain: SITE_DOMAIN,
  siteOrigin: SITE_ORIGIN,
  businessName: "[Registered business / proprietor name]",
  businessType: "[Sole proprietorship / LLP / Pvt Ltd]",
  address: "[Registered address, City, State, PIN code, India]",
  supportEmail: CONTACT_EMAIL,
  privacyEmail: PRIVACY_EMAIL,
  jurisdictionCity: "[Your city]",
  grievanceOfficer: {
    name: "[Grievance Officer full name]",
    designation: "Grievance Officer",
    email: PRIVACY_EMAIL,
    phone: "[+91 XXXXX XXXXX]",
    hours: "Monday to Friday, 10:00 to 18:00 IST",
  },
  lastUpdated: "27 December 2026",
  policyVersion: "2026-12-27",
};

/** True if a legal value is still an unfilled [placeholder]. */
export function isPlaceholder(value: string): boolean {
  return /^\[.*\]$/.test(value.trim());
}

/** True while any business / grievance field is still a placeholder. */
export function hasLegalPlaceholders(): boolean {
  const g = LEGAL.grievanceOfficer;
  return [
    LEGAL.businessName,
    LEGAL.address,
    LEGAL.supportEmail,
    g.name,
    g.email,
    g.phone,
  ].some(isPlaceholder);
}
